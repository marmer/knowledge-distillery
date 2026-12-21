// Fassungslauf (Spec #202, Kandidat 2, Ticket #208): der Ablauf hinter ./brain fassungen als
// tiefes Modul hinter den Seams — raw/-Walk über listeDateien (wurzel.ts, #207), Fassungs-Bytes
// über den Lese-Seam liesFassung/istFassungErreichbar (fassung.ts, Spec #195), neue Fassungen
// über den Schreib-Seam legeFassungAb (ablage.ts, Spec #195). Der Befehl befehle/fassungen.ts
// parst nur noch die Argumente und druckt das Ergebnis als JSON.
import { closeSync, openSync, readFileSync, readSync, unlinkSync } from "node:fs";
import { extname } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { MARKENREGISTER } from "../wiki/pruefkorb.ts";
import { FASSUNGEN, QUELLENREGISTER, RAW, absolut, istAusgelassen, listeDateien } from "../wurzel.ts";
import { legeFassungAb, materialisiereFassung } from "./ablage.ts";
import { type ExterneDatei, externeDateien, waehleAus } from "./extern.ts";
import { istFassungErreichbar, liesFassung } from "./fassung.ts";
import { type Kandidat, kandidatAusExtern, kandidatAusRaw } from "./kandidat.ts";
import {
  type Ablage,
  type Quelle,
  type Register,
  istExtern,
  ladeRegister,
  letzteFassung,
  neueId,
  pruefsumme,
  speichereRegister,
} from "./register.ts";
import { gleicheFassung, kopieMitInhalt, ordneZu } from "./zuordnung.ts";

/** Alle Status, die ein Lauf melden kann (das Schema beschreibt jeden). */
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
export type Befund =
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
export type Eintrag = { quelle: string; pfad: string; original?: string } & Befund;

/** Was die Optionen des Aufrufs verlangen (vom Befehl geparst). */
export type Modus = {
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

/** Eintrag der --offen-Liste: externe Datei mit `ort`, lose Datei in raw/ nur mit `pfad`. */
export type Offen = { ort: string; pfad: string; original: string; fehler?: string } | { pfad: string };

/** Zustand eines Laufs. `abweichend`: lose Kopien mit nicht erfasstem Stand, deren Original gefunden wurde. */
type Lauf = { wurzel: string; register: Register; modus: Modus; abweichend: Set<string> };

/**
 * Der eine Einstieg des Moduls: führt den Lauf nach `modus` aus und gibt das JSON-fertige Ergebnis
 * zurück — die Befunde des Prüf-/Erfassungs-Laufs, die --offen-Liste oder den einen
 * materialisiert-Eintrag. Erwartbare Fehler werfen Abbruch (Abbruch des Befehls).
 */
export async function fahreLauf(wurzel: string, modus: Modus): Promise<(Eintrag | Offen)[]> {
  const register = ladeRegister(wurzel);
  if (modus.materialisieren !== undefined) {
    const { quelle, fassung } = materialisiereFassung(wurzel, register, modus.materialisieren);
    return [{ quelle: quelle.id, pfad: quelle.pfad, status: "materialisiert", fassung: fassung.datei }];
  }
  if (modus.offen) {
    return modus.extern
      ? nichtErfasst(waehleAus(externeDateien(wurzel, register), modus.auswahl, register), register)
      : loseNichtErfasst(wurzel, register);
  }
  const lauf: Lauf = { wurzel, register, modus, abweichend: new Set() };
  const ergebnis: Eintrag[] = [];
  for (const kandidat of kandidaten(lauf)) {
    const eintrag = await pruefe(lauf, kandidat);
    if (eintrag) ergebnis.push(eintrag);
  }
  const ablehnung = speichereRegister(wurzel, register);
  if (ablehnung) throw new Abbruch(ablehnung.grund, 1);
  return ergebnis;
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
function nichtErfasst(dateien: ExterneDatei[], register: Register): Offen[] {
  const erfasst = new Set(register.quellen.map((q) => q.pfad));
  return dateien
    .filter((d) => !erfasst.has(d.pfad))
    .map(({ ort, pfad, original }) => {
      const fehler = lesefehler(original);
      return { ort, pfad, original, ...(fehler ? { fehler } : {}) };
    });
}

/** Lose Dateien in raw/, deren Ort noch keine Quelle im Register hat. */
function loseNichtErfasst(wurzel: string, register: Register): Offen[] {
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
  return listeDateien(wurzel, RAW, (name, pfad) => istAusgelassen(name) || ausgenommen.has(pfad));
}
