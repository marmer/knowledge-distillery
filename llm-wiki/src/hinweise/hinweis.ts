// Hinweissuchen (interne Nahtstelle von `./brain hinweise`): finden Auffälligkeiten für den Lint-Lauf,
// die kein Fehler sind. Ein Hinweis hat dieselbe Form wie ein Befund von pruefen ({regel, datei, meldung}).
// Neue Suche = neue Datei unter hinweise/ und ein Eintrag in HINWEISSUCHEN (befehle/hinweise.ts).
import type { Befund, Wiki } from "../pruefen/regel.ts";

export type Hinweis = Befund;

export type Hinweissuche = {
  name: string;
  finde(wiki: Wiki): Hinweis[] | Promise<Hinweis[]>;
};
