// Hinweis: Eine arc42-Seite hat ein Mermaid-Diagramm, aber keine Tabelle. Das Diagramm zeigt nur Namen und
// Beziehungen; Details und Belege stehen in einer Tabelle daneben (Schema, „Darstellungen“).
import { visit } from "unist-util-visit";
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { istArc42Seite } from "../wiki/arc42.ts";

const REGEL = "diagramm-ohne-tabelle";

export const diagrammOhneTabelle: Hinweissuche = {
  name: REGEL,
  finde({ seiten }) {
    const hinweise: Hinweis[] = [];
    for (const seite of seiten.filter(istArc42Seite)) {
      let diagramm = false;
      let tabelle = false;
      visit(seite.baum, (knoten) => {
        if (knoten.type === "code" && knoten.lang === "mermaid") diagramm = true;
        if (knoten.type === "table") tabelle = true;
      });
      if (diagramm && !tabelle) {
        hinweise.push({
          regel: REGEL,
          datei: seite.datei,
          meldung:
            "Diagramm ohne Tabelle daneben. Das Diagramm zeigt nur Namen und Beziehungen; Beschreibung, Technologie und Belege gehören in eine Tabelle neben das Diagramm.",
        });
      }
    }
    return hinweise;
  },
};
