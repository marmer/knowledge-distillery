// Prüfregeln (interne Nahtstelle von `./brain pruefen`).
// Neue Regel = neue Datei unter regeln/ und ein Eintrag in REGELN (regeln/index.ts).
import { type Laufspeicher, neuerLaufspeicher } from "../auszug/stellen.ts";
import { excelZeilen } from "../wiki/excel-zeilen.ts";
import type { Seite } from "../wiki/seiten.ts";

export type Befund = {
  /** Name der Regel, die den Befund erzeugt hat */
  regel: string;
  /** Betroffene Datei relativ zur Wurzel */
  datei: string;
  meldung: string;
};

/**
 * Was jede Regel sieht: alle Markdown-Dateien in content/ (auch index.md und log.md). `lauf` ist der Zwischenspeicher
 * des Prüflaufs (werteAus); ohne ihn gilt ein eigener Zwischenspeicher für den einzelnen Aufruf (laufVon).
 */
export type Wiki = { wurzel: string; seiten: Seite[]; lauf?: Laufspeicher };

/** Zwischenspeicher des Laufs, zu dem dieser Wiki-Stand gehört. */
export function laufVon(wiki: Wiki): Laufspeicher {
  return wiki.lauf ?? neuerLaufspeicher(wiki.wurzel, excelZeilen(wiki.seiten));
}

export type Regel = {
  name: string;
  pruefe(wiki: Wiki): Befund[] | Promise<Befund[]>;
};
