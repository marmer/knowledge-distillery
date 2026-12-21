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
// Dünner Adapter (Spec #202, Kandidat 2, Ticket #208): Dieser Befehl parst nur die Argumente und
// druckt das JSON; der Lauf-Ablauf liegt im tiefen Modul quellen/lauf.ts hinter den Seams.
import { Abbruch } from "../abbruch.ts";
import { type Modus, fahreLauf } from "../quellen/lauf.ts";
import { type Ablage, kennungAusText } from "../quellen/register.ts";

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

export async function fassungen(wurzel: string, argumente: string[]): Promise<number> {
  const modus = parseOptionen(argumente);
  const ergebnis = await fahreLauf(wurzel, modus);
  console.log(JSON.stringify(ergebnis, null, 2));
  return 0;
}
