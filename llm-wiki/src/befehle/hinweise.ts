// ./brain hinweise [seiten…]: Funde für den Lint-Lauf, die kein Fehler sind, als JSON-Liste
// (gleiche Form wie bei pruefen). Exit-Code immer 0: Ein Hinweis macht main nicht rot,
// der Lint-Skill entscheidet je Fund (beheben, markieren oder als Vorschlag nennen).
import type { Hinweissuche } from "../hinweise/hinweis.ts";
import { abloesung } from "../hinweise/abloesung.ts";
import { antwortVeraltet } from "../hinweise/antwort-veraltet.ts";
import { bildlastig } from "../hinweise/bildlastig.ts";
import { deckungVeraltet } from "../hinweise/deckung-veraltet.ts";
import { diagrammOhneTabelle } from "../hinweise/diagramm-ohne-tabelle.ts";
import { herkunftNichtAufloesbar } from "../hinweise/herkunft-nicht-aufloesbar.ts";
import { herkunftUnbekannt } from "../hinweise/herkunft-unbekannt.ts";
import { paketBesteNichtIngestiert, varianteOhneHauptdatei } from "../hinweise/paket.ts";
import { staleAfter } from "../hinweise/stale-after.ts";
import { verwaist } from "../hinweise/verwaist.ts";
import { zielStandVeraltet } from "../hinweise/ziel-stand-veraltet.ts";
import { werteAus } from "../wiki/auswertung.ts";

/** Alle Hinweissuchen in der Reihenfolge, in der ihre Funde erscheinen. */
const HINWEISSUCHEN: Hinweissuche[] = [
  verwaist,
  antwortVeraltet,
  deckungVeraltet,
  herkunftUnbekannt,
  herkunftNichtAufloesbar,
  varianteOhneHauptdatei,
  paketBesteNichtIngestiert,
  zielStandVeraltet,
  bildlastig,
  diagrammOhneTabelle,
  staleAfter,
  abloesung,
];
export async function hinweise(wurzel: string, argumente: string[]): Promise<number> {
  const befunde = await werteAus(
    wurzel,
    argumente,
    HINWEISSUCHEN.map((suche) => (wiki) => suche.finde(wiki)),
    "hinweise",
  );
  console.log(JSON.stringify(befunde, null, 2));
  return 0;
}
