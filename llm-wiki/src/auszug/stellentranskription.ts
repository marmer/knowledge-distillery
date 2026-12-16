// Transkription je Folie oder PDF-Seite: eine Datei neben der Fassung mit je einer Marke
// `[Stelle: <Art> <Nummer>]` (Art = Folie oder Seite) und dem abgeschriebenen Text darunter.
// Der Adapter hängt den Text unter die Stelle der Fassung (`Transkription:`), damit `pruefen` Belege
// wörtlich prüfen kann.
import { Abbruch } from "../abbruch.ts";

/**
 * Ab so vielen Zeichen eigenem Text (ohne Titel, Fußzeile, Foliennummer) gilt eine Seite oder Folie mit Bild nicht
 * als bildlastig.
 */
export const BILDLASTIG_BIS_ZEICHEN = 80;

/** Zerlegt eine Transkription je Stelle: Nummer → Text. Unzulässiges bricht ab. */
export function zerlegeTranskription(text: string, art: string): Map<string, string> {
  const ergebnis = new Map<string, string>();
  let aktuell: string | null = null;
  const zeilen: Record<string, string[]> = {};
  for (const zeile of text.split(/\r?\n/)) {
    const marke = /^\[Stelle: (.*)\]$/.exec(zeile);
    if (marke) {
      const m = new RegExp(String.raw`^${art} (\d+)$`).exec(marke[1]);
      if (!m) {
        throw new Abbruch(
          `Die Transkription darf nur Marken [Stelle: ${art} <Nummer>] enthalten, nicht [Stelle: ${marke[1]}].`,
        );
      }
      if (zeilen[m[1]]) throw new Abbruch(`Die Transkription enthält [Stelle: ${art} ${m[1]}] mehrfach.`);
      aktuell = m[1];
      zeilen[aktuell] = [];
    } else if (aktuell) zeilen[aktuell].push(zeile);
    else if (zeile.trim()) {
      throw new Abbruch(`Die Transkription muss mit einer Marke [Stelle: ${art} <Nummer>] beginnen.`);
    }
  }
  for (const [nummer, z] of Object.entries(zeilen)) ergebnis.set(nummer, z.join("\n").trim());
  return ergebnis;
}

/** Hängt die Transkription einer Stelle an ihren Abschnitt im Auszug. */
export function mitTranskription(abschnitt: string, text: string | undefined): string {
  return text ? `${abschnitt.trimEnd()}\n\nTranskription:\n\n${text}\n` : abschnitt;
}

/** Prüft, dass jede transkribierte Stelle in der Fassung vorkommt. */
export function pruefeVorhandene(transkribiert: Map<string, string>, vorhanden: number, art: string): void {
  for (const nummer of transkribiert.keys()) {
    if (Number(nummer) < 1 || Number(nummer) > vorhanden) {
      throw new Abbruch(
        `Die Transkription nennt [Stelle: ${art} ${nummer}]; die Fassung hat nur ${vorhanden} ${art === "Folie" ? "Folien" : "Seiten"}.`,
      );
    }
  }
}
