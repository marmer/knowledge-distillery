// Leitfaden je arc42-Kapitel (#330): Zweck, Standardform, Prüffragen, empfohlene Darstellung.
// Die Daten liegen je Kapitelgruppe in einer eigenen Datei (kap-01-04, kap-05-08, kap-09-12);
// die Ziel-Seite ergänzt oder überschreibt die Prüffragen (Schema, „Bereich arc42“).
import { toString } from "mdast-util-to-string";
import { KAPITEL } from "../arc42.ts";
import type { Seite } from "../seiten.ts";
import { zielSeite } from "../ziel-stand.ts";
import { KAPITEL_1_BIS_4 } from "./kap-01-04.ts";
import { KAPITEL_5_BIS_8 } from "./kap-05-08.ts";
import { KAPITEL_9_BIS_12 } from "./kap-09-12.ts";
import type { LeitfadenDaten } from "./typ.ts";

export type Abweichung = "keine" | "ergaenzt" | "ueberschrieben";

export type KapitelLeitfaden = LeitfadenDaten & {
  kapitel: number;
  titel: string;
  abweichung: Abweichung;
};

/** Überschrift der Ziel-Seite, unter der die Prüffragen je Kapitel stehen. */
export const ZIEL_ABSCHNITT = "arc42-Prüffragen";

const DATEN: Record<number, LeitfadenDaten> = { ...KAPITEL_1_BIS_4, ...KAPITEL_5_BIS_8, ...KAPITEL_9_BIS_12 };

type Vorgabe = { ueberschreibt: boolean; fragen: string[] };

/**
 * Liest die Vorgaben der Ziel-Seite: `## arc42-Prüffragen`, darunter `### Kapitel <nr>` (ergänzt)
 * oder `### Kapitel <nr> (überschreiben)` mit den Fragen als Liste.
 */
export function vorgabenDerZiel(ziel: Seite | undefined): Map<number, Vorgabe> {
  const vorgaben = new Map<number, Vorgabe>();
  if (!ziel) return vorgaben;
  let imAbschnitt = false;
  let aktuell: Vorgabe | undefined;
  for (const knoten of ziel.baum.children) {
    if (knoten.type === "heading" && knoten.depth <= 2) {
      imAbschnitt = toString(knoten).trim().toLowerCase() === ZIEL_ABSCHNITT.toLowerCase();
      aktuell = undefined;
    } else if (imAbschnitt && knoten.type === "heading" && knoten.depth === 3) {
      const treffer = /^kapitel\s+(\d+)(?:\s*\((erg[äa]nzen|[üu]berschreiben)\))?\s*$/i.exec(toString(knoten).trim());
      aktuell = undefined;
      if (treffer) {
        const zusatz = treffer[2]?.toLowerCase() ?? "";
        aktuell = { ueberschreibt: zusatz.startsWith("ü") || zusatz.startsWith("u"), fragen: [] };
        vorgaben.set(Number(treffer[1]), aktuell);
      }
    } else if (aktuell && knoten.type === "list") {
      for (const punkt of knoten.children) aktuell.fragen.push(toString(punkt).trim());
    }
  }
  return vorgaben;
}

/** Leitfaden aller zwölf Kapitel, mit den Vorgaben der Ziel-Seite (falls vorhanden) eingearbeitet. */
export function leitfaden(seiten: Seite[]): KapitelLeitfaden[] {
  const vorgaben = vorgabenDerZiel(zielSeite(seiten));
  return KAPITEL.map((k) => {
    const daten = DATEN[k.nr];
    const vorgabe = vorgaben.get(k.nr);
    if (!vorgabe || vorgabe.fragen.length === 0) {
      return { kapitel: k.nr, titel: k.titel, ...daten, pruefFragen: [...daten.pruefFragen], abweichung: "keine" };
    }
    const ueberschrieben = vorgabe.ueberschreibt;
    return {
      kapitel: k.nr,
      titel: k.titel,
      ...daten,
      pruefFragen: ueberschrieben ? vorgabe.fragen : [...daten.pruefFragen, ...vorgabe.fragen],
      abweichung: ueberschrieben ? "ueberschrieben" : "ergaenzt",
    };
  });
}
