// ./brain fassungen: erkennt neue Stände der Quellen in raw/ per Prüfsumme und legt
// jede neue Fassung unveränderlich unter raw/fassungen/ ab (ADR 0003). Eine neue Datei mit dem
// Inhalt einer schon erfassten Quelle meldet es als „doppelt“ (z. B. dieselbe Datei aus zwei Ordnern).
// Mit --extern prüft es zusätzlich die externen Quellen aus .local/externe-quellen.txt (nur lesend)
// und ordnet bestehende Quellen aus raw/ per Prüfsumme ihrem Original zu („zugeordnet“, #306).
// Mit --bekannte nur die Quellen mit bekannter Herkunft, ohne Neues anzulegen (#311).
// Mit einer Auswahl nur die gewählten externen Dateien, ohne raw/ zu lesen (#307, Nachlese #290).
// Lose Dateien in raw/ (von Hand abgelegt) erfasst es ohne --extern wie externe Dateien: Die lose Datei
// entfällt, ihr Inhalt liegt als Fassung vor; --offen ohne --extern listet sie lesend (#386).
// Die Ablage der Fassung wählt der Schreib-Seam (Spec #195, Ticket #198): referenz (Default bei
// extern:…, keine Bytes in raw/), kopie (Bytes nach raw/fassungen/, Default sonst) oder inhalt
// (nur extrahierter Inhalt in raw/); pro Eintrag ablage:<modus> in .local/externe-quellen.txt,
// pro Lauf --ablage <modus> als Override.
// Mit --materialisieren <id> (Quellen-ID oder Fassungs-Datei) wird eine einzelne als Referenz
// erfasste Fassung explizit als Kopie nach raw/ gezogen und ihre ablage auf „kopie“ gesetzt —
// für Fassungen, deren externes Original derzeit nicht erreichbar ist, deren Belege aber gerettet
// werden sollen (kein Auto-Copy; Spec #195, Ticket #199). Die Fassungs-Datei ändert sich nicht,
// Belege bleiben gültig.
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, extname } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { legeFassungAb } from "../quellen/ablage.ts";
import { type ExterneDatei, externeDateien, waehleAus } from "../quellen/extern.ts";
import { istFassungErreichbar, liesFassung } from "../quellen/fassung.ts";
import { type Kandidat, kandidatAusExtern, kandidatAusRaw } from "../quellen/kandidat.ts";
import {
  type Ablage,
  type Fassung,
  type Quelle,
  type Register,
  ablageDer,
  kennungAusText,
  istExtern,
  ladeRegister,
  letzteFassung,
  neueId,
  pruefsumme,
  speichereRegister,
} from "../quellen/register.ts";
import { gleicheFassung, kopieMitInhalt, ordneZu } from "../quellen/zuordnung.ts";
import { MARKENREGISTER } from "../wiki/pruefkorb.ts";
import { FASSUNGEN, QUELLENREGISTER, RAW, absolut } from "../wurzel.ts";

/** Alle Status, die `fassungen` melden kann (das Schema beschreibt jeden). */
export const FASSUNGS_STATUS = [
  "neu",
  "geändert",
  "unverändert",
  "doppelt",
  "unlesbar",
  "zugeordnet",
  "kopie-abweichend",
  "materialisiert",
] as const;

/** Je Status die Felder, die nur dort vorkommen. */
type Befund =
  | { status: "neu"; fassung: string }
  | { status: "geändert"; fassung: string; vorige: string }
  | { status: "unverändert"; fassung: string }
  /** Inhalt liegt schon als Fassung der Quelle `wie` vor */
  | { status: "doppelt"; fassung: string; wie: string }
  /** Fehlercode und Meldung beim Lesen */
  | { status: "unlesbar"; fehler: string }
  /** `vorher`: bisheriger Ort in raw/; `entfernt`: entfernte lose Arbeitskopie (ihr Inhalt liegt als Fassung vor) */
  | { status: "zugeordnet"; fassung: string; vorher: string; entfernt?: string }
  /** Die lose Kopie `vorher` hat einen nicht erfassten Stand; `meldung` sagt, was zu tun ist */
  | { status: "kopie-abweichend"; vorher: string; meldung: string }
  /** Die Referenz-Fassung `fassung` liegt jetzt als Kopie in raw/ (ablage „kopie“), Ticket #199 */
  | { status: "materialisiert"; fassung: string };

/** `original` (echter Pfad) steht nur bei externen Quellen und nie im Register. */
type Eintrag = { quelle: string; pfad: string; original?: string } & Befund;

/** Was die Optionen des Aufrufs verlangen. */
type Modus = {
  extern: boolean;
  /** nur diese externen Dateien prüfen (siehe waehleAus) */
  auswahl: string[];
  /** nur bestehende Quellen ihrem Original zuordnen; nichts Neues erfassen */
  nurZuordnen: boolean;
  /** nur auflisten, welche externen Dateien (mit --extern) bzw. losen Dateien in raw/ noch nicht erfasst sind; nichts anlegen */
  offen: boolean;
  /** nur Quellen mit bekannter Herkunft auf Änderungen prüfen; neue Dateien nicht anlegen */
  bekannte: boolean;
  /** neutrale Kennung für die eine gewählte Datei, falls sie eine neue Quelle wird (#320) */
  kennung?: string;
  /** Ablage-Modus für diesen Lauf; überschreibt ablage:<modus> des Eintrags (Spec #195, Ticket #198) */
  ablage?: Ablage;
  /** Eine einzelne Referenz-Fassung materialisieren: Quellen-ID oder Fassungs-Datei (Spec #195, Ticket #199) */
  materialisieren?: string;
};

const OPTIONEN = new Set([
  "--extern",
  "--nur-zuordnen",
  "--offen",
  "--bekannte",
  "--kennung",
  "--ablage",
  "--materialisieren",
]);

const ABLAGEN: readonly Ablage[] = ["referenz", "kopie", "inhalt"];

/** Wert und Position von `--ablage`; undefined ohne die Option. Fehlt der Wert oder ist er ungültig, bricht der Aufruf ab. */
function ablageAus(alle: string[]): { stelle: number; wert: Ablage } | undefined {
  const stelle = alle.indexOf("--ablage");
  if (stelle < 0) return undefined;
  const wert = alle[stelle + 1];
  if (wert === undefined || wert.startsWith("--") || !ABLAGEN.includes(wert as Ablage)) {
    throw new Abbruch("--ablage braucht einen Modus: referenz, kopie oder inhalt (z. B. --ablage kopie).");
  }
  return { stelle, wert: wert as Ablage };
}

/** Wert und Position von `--kennung`; undefined ohne die Option. Fehlt der Wert oder ist er ungültig, bricht der Aufruf ab. */
function kennungAus(alle: string[]): { stelle: number; wert: string } | undefined {
  const stelle = alle.indexOf("--kennung");
  if (stelle < 0) return undefined;
  const wert = alle[stelle + 1];
  if (wert === undefined || wert.startsWith("--") || kennungAusText(wert) === "") {
    throw new Abbruch("--kennung braucht eine Kennung aus Buchstaben oder Ziffern (z. B. --kennung workshop-termine).");
  }
  return { stelle, wert };
}

/** Wert und Position von `--materialisieren`; undefined ohne die Option. Fehlt der Wert, bricht der Aufruf ab. */
function materialisierenAus(alle: string[]): { stelle: number; wert: string } | undefined {
  const stelle = alle.indexOf("--materialisieren");
  if (stelle < 0) return undefined;
  const wert = alle[stelle + 1];
  if (wert === undefined || wert.startsWith("--")) {
    throw new Abbruch(
      "--materialisieren braucht eine Quellen-ID oder Fassungs-Datei (z. B. --materialisieren workshop).",
    );
  }
  return { stelle, wert };
}

function parseOptionen(alle: string[]): Modus {
  const unbekannt = alle.filter((a) => a.startsWith("--") && !OPTIONEN.has(a));
  if (unbekannt.length > 0) throw new Abbruch(`Unbekannte Argumente: ${unbekannt.join(" ")}`);
  const kennung = kennungAus(alle);
  const ablage = ablageAus(alle);
  const materialisieren = materialisierenAus(alle);
  const auszulassen = new Set<number>();
  for (const paar of [kennung, ablage, materialisieren]) {
    if (paar) {
      auszulassen.add(paar.stelle);
      auszulassen.add(paar.stelle + 1);
    }
  }
  const argumente = alle.filter((_, i) => !auszulassen.has(i));
  const modus: Modus = {
    extern: argumente.includes("--extern"),
    auswahl: argumente.filter((a) => !a.startsWith("--")),
    ...(kennung === undefined ? {} : { kennung: kennung.wert }),
    ...(ablage === undefined ? {} : { ablage: ablage.wert }),
    ...(materialisieren === undefined ? {} : { materialisieren: materialisieren.wert }),
    nurZuordnen: argumente.includes("--nur-zuordnen"),
    offen: argumente.includes("--offen"),
    bekannte: argumente.includes("--bekannte"),
  };
  pruefeMaterialisieren(modus);
  pruefeOhneExtern(modus);
  pruefeKennung(modus);
  pruefeKombination(modus);
  pruefeAblage(modus);
  return modus;
}

/** --materialisieren steht allein: Es liest nur das Register und schreibt eine Kopie, kein Lauf über raw/ oder externe Quellen. */
function pruefeMaterialisieren(modus: Modus): void {
  if (modus.materialisieren === undefined) return;
  const kombiniertes = [
    modus.extern && "--extern",
    modus.nurZuordnen && "--nur-zuordnen",
    modus.offen && "--offen",
    modus.bekannte && "--bekannte",
    modus.kennung !== undefined && "--kennung",
    modus.ablage !== undefined && "--ablage",
    modus.auswahl.length > 0 && `Auswahl ${modus.auswahl.join(", ")}`,
  ].filter(Boolean);
  if (kombiniertes.length > 0) {
    throw new Abbruch(`--materialisieren ist nicht kombinierbar mit ${kombiniertes.join(", ")}.`);
  }
}

/** „referenz“ ohne --extern gäbe bei Quellen aus raw/ keine Bytes mehr her. */
function pruefeAblage(modus: Modus): void {
  if (modus.ablage === "referenz" && !modus.extern) {
    throw new Abbruch(
      "--ablage referenz gilt nur zusammen mit --extern (bei Quellen aus raw/ lägen sonst keine Bytes mehr vor).",
    );
  }
}

/** Ohne --extern gelten nur die Optionen für raw/; Auswahl und die beiden externen Schalter brechen ab. */
function pruefeOhneExtern(modus: Modus): void {
  if (modus.extern) return;
  if (modus.auswahl.length > 0)
    throw new Abbruch(`Eine Auswahl (${modus.auswahl.join(", ")}) gilt nur zusammen mit --extern.`);
  if (modus.nurZuordnen) throw new Abbruch("--nur-zuordnen gilt nur zusammen mit --extern.");
  if (modus.bekannte) throw new Abbruch("--bekannte gilt nur zusammen mit --extern.");
}

/** --kennung benennt genau eine neue Quelle aus einer Auswahl mit --extern; andere Schalter vertragen sich nicht damit. */
function pruefeKennung(modus: Modus): void {
  if (modus.kennung === undefined) return;
  if (!modus.extern || modus.auswahl.length === 0) {
    throw new Abbruch("--kennung gilt nur zusammen mit --extern und einer Auswahl.");
  }
  if (modus.offen || modus.nurZuordnen || modus.bekannte) {
    throw new Abbruch("--kennung ist nicht kombinierbar mit --offen, --nur-zuordnen oder --bekannte.");
  }
}

/** Die Schalter für Offenes, Zuordnen und bekannte Quellen schließen sich aus bzw. schränken einander ein. */
function pruefeKombination(modus: Modus): void {
  if (modus.offen && modus.nurZuordnen) throw new Abbruch("--offen und --nur-zuordnen schließen sich aus.");
  if (modus.bekannte && (modus.offen || modus.nurZuordnen || modus.auswahl.length > 0)) {
    throw new Abbruch("--bekannte ist nicht kombinierbar mit --offen, --nur-zuordnen oder einer Auswahl.");
  }
}

/** Zustand eines Laufs. `abweichend`: lose Kopien mit nicht erfasstem Stand, deren Original gefunden wurde. */
type Lauf = { wurzel: string; register: Register; modus: Modus; abweichend: Set<string> };

/**
 * Materialisiert eine einzelne als Referenz erfasste Fassung (Ticket #199): `id` ist die Quellen-ID
 * (dann die neueste Fassung) oder die Fassungs-Datei. Die Bytes kommen über den Lese-Seam vom
 * externen Original (Prüfsumme verifiziert) und landen als Kopie bei der Fassungs-Datei in raw/;
 * ablage wird auf „kopie“ gesetzt. Die Fassungs-Datei ändert sich nicht, Belege bleiben gültig.
 * Ist das Original derzeit nicht erreichbar, bricht der Lese-Seam mit herkunft-nicht-aufloesbar ab.
 */
function materialisiere(wurzel: string, register: Register, id: string): Eintrag {
  const quelle = register.quellen.find((q) => q.id === id);
  const fassung: Fassung | undefined = quelle
    ? letzteFassung(quelle)
    : register.quellen.flatMap((q) => q.fassungen).find((f) => f.datei === id);
  const quelleDerFassung = quelle ?? register.quellen.find((q) => q.fassungen.includes(fassung as Fassung));
  if (!quelleDerFassung || !fassung) {
    throw new Abbruch(`Keine Quelle oder Fassung „${id}“ im Quellenregister.`, 2);
  }
  const ablage = ablageDer(fassung);
  if (ablage === "kopie") {
    throw new Abbruch(
      `Die neueste Fassung von Quelle „${quelleDerFassung.id}“ (${fassung.datei}) liegt schon als Kopie in raw/; nichts zu materialisieren.`,
      2,
    );
  }
  if (ablage !== "referenz") {
    throw new Abbruch(
      `Die Fassung ${fassung.datei} ist als „${ablage}“ abgelegt; materialisieren kann nur Referenz-Fassungen als Kopie nach raw/ ziehen.`,
      2,
    );
  }
  // Bytes über den Lese-Seam: nur erreichbar, wenn das externe Original lesbar ist und die Prüfsumme passt.
  const inhalt = liesFassung(wurzel, register, fassung).inhalt;
  if (pruefsumme(inhalt) !== fassung.pruefsumme) {
    throw new Abbruch(`Prüfsumme der Fassung ${fassung.datei} weicht ab; nichts wird abgelegt.`, 1);
  }
  const ziel = absolut(wurzel, fassung.datei);
  mkdirSync(dirname(ziel), { recursive: true });
  writeFileSync(ziel, inhalt);
  fassung.ablage = "kopie";
  return { quelle: quelleDerFassung.id, pfad: quelleDerFassung.pfad, status: "materialisiert", fassung: fassung.datei };
}

export async function fassungen(wurzel: string, argumente: string[]): Promise<number> {
  const modus = parseOptionen(argumente);
  const register = ladeRegister(wurzel);
  if (modus.materialisieren !== undefined) {
    const eintrag = materialisiere(wurzel, register, modus.materialisieren);
    speichereRegister(wurzel, register);
    console.log(JSON.stringify([eintrag], null, 2));
    return 0;
  }
  if (modus.offen) {
    const offen = modus.extern
      ? nichtErfasst(waehleAus(externeDateien(wurzel, register), modus.auswahl, register), register)
      : loseNichtErfasst(wurzel, register);
    console.log(JSON.stringify(offen, null, 2));
    return 0;
  }
  const lauf: Lauf = { wurzel, register, modus, abweichend: new Set() };
  const ergebnis: Eintrag[] = [];
  for (const kandidat of kandidaten(lauf)) {
    const eintrag = await pruefe(lauf, kandidat);
    if (eintrag) ergebnis.push(eintrag);
  }
  speichereRegister(wurzel, register);
  console.log(JSON.stringify(ergebnis, null, 2));
  return 0;
}

/**
 * Zu prüfende Dateien. Externe zuerst: Eine Zuordnung entfernt die lose Kopie in raw/, bevor raw/ gelesen wird.
 * raw/ nur ohne Auswahl, --nur-zuordnen und --bekannte: Sie sollen nichts anderes anlegen.
 */
function* kandidaten(lauf: Lauf): Generator<Kandidat> {
  const { modus } = lauf;
  if (modus.extern) yield* externeKandidaten(lauf);
  if (modus.nurZuordnen || modus.bekannte || modus.auswahl.length > 0) return;
  const lose = quellenInRaw(lauf.wurzel);
  yield* loseKandidaten(lauf, lose);
  yield* erfassteLoseKandidaten(lauf, lose);
}

/** Die ausgewählten externen Dateien; mit --bekannte nur die, deren Ort schon eine Quelle ist. */
function* externeKandidaten({ wurzel, register, modus }: Lauf): Generator<Kandidat> {
  const bekanntePfade = new Set(register.quellen.map((q) => q.pfad));
  const gewaehlt = waehleAus(externeDateien(wurzel, register), modus.auswahl, register);
  if (modus.kennung !== undefined && gewaehlt.length !== 1) {
    throw new Abbruch(`--kennung gilt für genau eine Datei, die Auswahl trifft ${gewaehlt.length}.`, 2);
  }
  for (const datei of gewaehlt) {
    if (!modus.bekannte || bekanntePfade.has(datei.pfad)) yield kandidatAusExtern(datei);
  }
}

/** Lose Dateien in raw/; die im Lauf schon als abweichende Kopie gemeldeten fallen weg. */
function* loseKandidaten({ wurzel, abweichend }: Lauf, lose: string[]): Generator<Kandidat> {
  for (const pfad of lose) {
    if (!abweichend.has(pfad)) yield kandidatAusRaw(wurzel, pfad);
  }
}

/** Erfasste lose Dateien sind aus raw/ entfallen; ihre neueste Fassung steht für sie ein (Status unverändert). */
function* erfassteLoseKandidaten({ wurzel, register }: Lauf, lose: string[]): Generator<Kandidat> {
  for (const quelle of register.quellen) {
    const fassung = letzteFassung(quelle);
    if (!fassung || istExtern(quelle.pfad) || lose.includes(quelle.pfad)) continue;
    // Erreichbarkeit über den Lese-Seam: Kopie in raw/ oder externes Original (Spec #195).
    if (!istFassungErreichbar(wurzel, register, fassung)) continue;
    yield { ...kandidatAusRaw(wurzel, quelle.pfad), quelldatei: absolut(wurzel, fassung.datei), fassung };
  }
}

/** Eintrag für die Ausgabe; `original` nur bei externen Quellen, am Ende. */
function eintrag(kandidat: Kandidat, quelle: string, befund: Befund): Eintrag {
  return { quelle, pfad: kandidat.pfad, ...befund, ...(kandidat.herkunft ? { original: kandidat.herkunft } : {}) };
}

/** Prüft eine Datei gegen das Register und erfasst sie bei Bedarf; undefined, wenn nichts zu melden ist. */
async function pruefe(lauf: Lauf, kandidat: Kandidat): Promise<Eintrag | undefined> {
  const { wurzel, register, modus } = lauf;
  const quelle = register.quellen.find((q) => q.pfad === kandidat.pfad);
  // Externe Dateien können unlesbar sein (z. B. nur in der Cloud liegende Platzhalter): melden, weiter.
  // Fassungs-Bytes liest der Lese-Seam (Kopie oder externes Original, Spec #195).
  let inhalt: Buffer;
  try {
    inhalt = kandidat.fassung
      ? liesFassung(wurzel, register, kandidat.fassung).inhalt
      : readFileSync(kandidat.quelldatei);
  } catch (error) {
    if (!kandidat.herkunft) throw error;
    return eintrag(kandidat, quelle?.id ?? "", { status: "unlesbar", fehler: (error as Error).message });
  }
  const summe = pruefsumme(inhalt);

  // Original einer Quelle, die bisher nur als Kopie in raw/ vorliegt (gleich der neuesten Fassung).
  const kopie = quelle || !kandidat.herkunft ? undefined : kopieMitInhalt(register, summe);
  if (kopie) return ordneKopieZu(lauf, kandidat, kopie);
  if (modus.nurZuordnen) return undefined;
  return await erfasse(lauf, kandidat, quelle, inhalt, summe);
}

/** Lässt die lose Kopie auf ihr Original zeigen (zugeordnet) oder meldet kopie-abweichend. */
function ordneKopieZu({ wurzel, abweichend }: Lauf, original: Kandidat, kopie: Quelle): Eintrag | undefined {
  const zuordnung = ordneZu(wurzel, kopie, original);
  if (!("abweichend" in zuordnung)) {
    return eintrag(original, kopie.id, { status: "zugeordnet", fassung: letzteFassung(kopie)!.datei, ...zuordnung });
  }
  // Nicht zuordnen und die Kopie in diesem Lauf nicht erfassen: Die Kuratierenden entscheiden.
  if (abweichend.has(zuordnung.abweichend)) return undefined;
  abweichend.add(zuordnung.abweichend);
  return eintrag(original, kopie.id, {
    status: "kopie-abweichend",
    vorher: zuordnung.abweichend,
    meldung: `Die lose Kopie ${zuordnung.abweichend} enthält einen nicht erfassten Stand; das Original gleicht der neuesten Fassung. Ist die Kopie überholt, sie entfernen und erneut zuordnen.`,
  });
}

/** unverändert, doppelt, oder neue Fassung über den Schreib-Seam ablegen (neu bzw. geändert). */
async function erfasse(
  { wurzel, register, modus }: Lauf,
  kandidat: Kandidat,
  bekannt: Quelle | undefined,
  inhalt: Buffer,
  summe: string,
): Promise<Eintrag | undefined> {
  const vorige = bekannt && letzteFassung(bekannt);
  if (bekannt && vorige?.pruefsumme === summe)
    return eintrag(kandidat, bekannt.id, { status: "unverändert", fassung: vorige.datei });
  // Eine Fassung ist unveränderlich: Ihr beschädigter Inhalt wird weder als neuer Stand erfasst noch gelöscht.
  if (!kandidat.herkunft && kandidat.quelldatei.startsWith(absolut(wurzel, FASSUNGEN))) return undefined;
  // Gleicher Inhalt wie eine schon erfasste Fassung (auch ein älterer Stand) unter anderem Namen: nichts anlegen.
  const gleich = bekannt ? undefined : gleicheFassung(register, summe);
  if (gleich)
    return eintrag(kandidat, gleich.quelle.id, {
      status: "doppelt",
      fassung: gleich.fassung.datei,
      wie: gleich.quelle.id,
    });

  let quelle = bekannt;
  if (!quelle) {
    quelle = {
      id: neueId(register, kandidat.idBasis, modus.kennung),
      pfad: kandidat.pfad,
      fassungen: [],
    } satisfies Quelle;
    register.quellen.push(quelle);
  }
  // Ablage über den Schreib-Seam: referenz/kopie/inhalt (Spec #195, Ticket #198); ohne --ablage
  // gilt der Standard des Eintrags (referenz bei extern:…, sonst kopie).
  const fassung = await legeFassungAb(
    wurzel,
    register,
    quelle,
    inhalt,
    modus.ablage,
    extname(kandidat.quelldatei).toLowerCase(),
  );
  // Lose Datei aus raw/: Ihr Inhalt liegt jetzt als Fassung vor, wie bei einer externen Datei.
  if (!kandidat.herkunft) unlinkSync(kandidat.quelldatei);
  return eintrag(
    kandidat,
    quelle.id,
    vorige
      ? { status: "geändert", fassung: fassung.datei, vorige: vorige.datei }
      : { status: "neu", fassung: fassung.datei },
  );
}

/**
 * Externe Dateien, deren Ort noch keine Quelle im Register hat; `ort` taugt direkt als Auswahl.
 * Gelesen wird nur ein Byte, um nicht lesbare Dateien (z. B. Cloud-Platzhalter) mit `fehler` zu kennzeichnen.
 */
function nichtErfasst(dateien: ExterneDatei[], register: Register) {
  const erfasst = new Set(register.quellen.map((q) => q.pfad));
  return dateien
    .filter((d) => !erfasst.has(d.pfad))
    .map(({ ort, pfad, original }) => {
      const fehler = lesefehler(original);
      return { ort, pfad, original, ...(fehler ? { fehler } : {}) };
    });
}

/** Lose Dateien in raw/, deren Ort noch keine Quelle im Register hat. */
function loseNichtErfasst(wurzel: string, register: Register) {
  const erfasst = new Set(register.quellen.map((q) => q.pfad));
  return quellenInRaw(wurzel)
    .filter((pfad) => !erfasst.has(pfad))
    .map((pfad) => ({ pfad }));
}

function lesefehler(datei: string): string | undefined {
  let fd: number | undefined;
  try {
    fd = openSync(datei, "r");
    readSync(fd, Buffer.alloc(1), 0, 1, 0);
    return undefined;
  } catch (error) {
    return (error as Error).message;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Alle Quelldateien in raw/, ohne Fassungen, Quellen- und Markenregister und versteckte Dateien. */
function quellenInRaw(wurzel: string): string[] {
  const ausgenommen = new Set([FASSUNGEN, QUELLENREGISTER, MARKENREGISTER]);
  const gefunden: string[] = [];
  const besuche = (ordner: string) => {
    for (const eintrag of readdirSync(absolut(wurzel, ordner), { withFileTypes: true })) {
      const pfad = `${ordner}/${eintrag.name}`;
      if (eintrag.name.startsWith(".") || ausgenommen.has(pfad)) continue;
      if (eintrag.isDirectory()) besuche(pfad);
      else if (eintrag.isFile()) gefunden.push(pfad);
    }
  };
  besuche(RAW);
  return gefunden.sort((a, b) => a.localeCompare(b));
}
