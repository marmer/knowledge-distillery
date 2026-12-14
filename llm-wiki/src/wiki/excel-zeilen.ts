// Grenze für „großes Blatt“ bei Excel (Schema, „Excel“): ganze Zahl ≥ 2 im Feld excelZeilen (felder.ts) der Ziel-Seite.
// Ein Blatt mit mehr belegten Zeilen wird in Zeilenbereiche geteilt, je Bereich höchstens so viele Zeilen.
import { felder } from "../felder.ts";
import type { Seite } from "./seiten.ts";
import { zielSeite } from "./ziel-stand.ts";

export const EXCEL_ZEILEN_STANDARD = 50;
export const EXCEL_ZEILEN_MINIMUM = 2;

/** Gültiger Wert oder undefined. */
function gueltig(wert: unknown): number | undefined {
  return Number.isInteger(wert) && (wert as number) >= EXCEL_ZEILEN_MINIMUM ? (wert as number) : undefined;
}

/** Wirksame Grenze: der Wert der Ziel-Seite, bei fehlendem oder ungültigem Wert der Standard. */
export function excelZeilen(seiten: Seite[]): number {
  return gueltig(zielSeite(seiten)?.frontmatter?.[felder.excelZeilen]) ?? EXCEL_ZEILEN_STANDARD;
}

/** Meldung zu einem ungültigen Wert auf der Ziel-Seite; undefined, wenn er fehlt oder passt. */
export function excelZeilenFehler(ziel: Seite): string | undefined {
  const roh = ziel.frontmatter?.[felder.excelZeilen];
  if (roh === undefined || gueltig(roh) !== undefined) return undefined;
  return `${felder.excelZeilen} (${JSON.stringify(roh)}) ist keine ganze Zahl ab ${EXCEL_ZEILEN_MINIMUM}; es gilt der Standard ${EXCEL_ZEILEN_STANDARD}.`;
}
