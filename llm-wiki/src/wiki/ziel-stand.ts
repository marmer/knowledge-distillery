// Ziel-Stand (Schema, „Ziel-Seite“ und „Quellenseite“): ganze Zahl ab 1 im Feld zielStand (felder.ts),
// auf der Ziel-Seite der aktuelle Stand, auf jeder Quellenseite der Stand ihres letzten vollständigen Lesens.
import { felder } from "../felder.ts";
import { SEITENTYP, seitenVomTyp, type Seite } from "./seiten.ts";

/** Stand als ganze Zahl ≥ 1, sonst undefined. */
export function zielStand(seite: Seite | undefined): number | undefined {
  const wert = seite?.frontmatter?.[felder.zielStand];
  return Number.isInteger(wert) && (wert as number) >= 1 ? (wert as number) : undefined;
}

export function zielSeite(seiten: Seite[]): Seite | undefined {
  return seitenVomTyp(seiten, SEITENTYP.ziel)[0];
}

export function quellenseiten(seiten: Seite[]): Seite[] {
  return seitenVomTyp(seiten, SEITENTYP.quelle);
}
