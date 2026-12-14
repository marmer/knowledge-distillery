// Prüfregeln (interne Nahtstelle von `./brain pruefen`).
// Neue Regel = neue Datei unter regeln/ und ein Eintrag in REGELN (regeln/index.ts).
import type { Seite } from "../wiki/seiten.ts";

export type Befund = {
  /** Name der Regel, die den Befund erzeugt hat */
  regel: string;
  /** Betroffene Datei relativ zur Wurzel */
  datei: string;
  meldung: string;
};

/** Was jede Regel sieht: alle Markdown-Dateien in content/ (auch index.md und log.md). */
export type Wiki = { wurzel: string; seiten: Seite[] };

export type Regel = {
  name: string;
  pruefe(wiki: Wiki): Befund[] | Promise<Befund[]>;
};
