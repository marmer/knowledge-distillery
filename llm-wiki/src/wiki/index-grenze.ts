// Grenze für Indizes (Schema, „Indizes“): ganze Zahl ≥ 2 im Feld indexGrenze (felder.ts) der Ziel-Seite.
// Ein Index mit mehr Einträgen wird von `aufbereiten` in Unter-Indizes geteilt.
import { felder } from "../felder.ts";
import type { Seite } from "./seiten.ts";
import { zielSeite } from "./ziel-stand.ts";

export const INDEX_GRENZE_STANDARD = 100;
export const INDEX_GRENZE_MINIMUM = 2;

/** Gültiger Wert oder undefined. */
function gueltig(wert: unknown): number | undefined {
  return Number.isInteger(wert) && (wert as number) >= INDEX_GRENZE_MINIMUM ? (wert as number) : undefined;
}

/** Wirksame Grenze: der Wert der Ziel-Seite, bei fehlendem oder ungültigem Wert der Standard. */
export function indexGrenze(seiten: Seite[]): number {
  return gueltig(zielSeite(seiten)?.frontmatter?.[felder.indexGrenze]) ?? INDEX_GRENZE_STANDARD;
}

/** Meldung zu einem ungültigen Wert auf der Ziel-Seite; undefined, wenn er fehlt oder passt. */
export function indexGrenzeFehler(ziel: Seite): string | undefined {
  const roh = ziel.frontmatter?.[felder.indexGrenze];
  if (roh === undefined || gueltig(roh) !== undefined) return undefined;
  return `${felder.indexGrenze} (${JSON.stringify(roh)}) ist keine ganze Zahl ab ${INDEX_GRENZE_MINIMUM}; es gilt der Standard ${INDEX_GRENZE_STANDARD}.`;
}
