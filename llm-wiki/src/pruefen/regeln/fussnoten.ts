// Regel: Jede Fußnote (Verweis oder Definition) ist ein Beleg, ihr Label also eine sources[].id
// derselben Seite. Auch `[^x]` ohne Definition (für remark nur Text) zählt als Fußnote.
import { visit } from "unist-util-visit";
import type { Befund, Regel } from "../regel.ts";
import { istInhaltsseite } from "../../wiki/seiten.ts";
import { wertText } from "../../wiki/wert.ts";

const ROHE_FUSSNOTE = /\[\^([^\]\s]+)\]/g;

export const fussnoten: Regel = {
  name: "fussnoten",
  pruefe({ seiten }) {
    const befunde: Befund[] = [];
    for (const seite of seiten.filter(istInhaltsseite)) {
      const sources = seite.frontmatter?.sources;
      if (!Array.isArray(sources)) continue; // meldet die Regel frontmatter
      const ids = new Set(sources.map((q) => wertText((q as { id?: unknown } | null)?.id)));
      const labels = new Set<string>();
      visit(seite.baum, (knoten) => {
        if (knoten.type === "footnoteReference" || knoten.type === "footnoteDefinition") {
          labels.add((knoten as { label?: string; identifier: string }).label ?? knoten.identifier);
        } else if (knoten.type === "text") {
          for (const treffer of knoten.value.matchAll(ROHE_FUSSNOTE)) labels.add(treffer[1]);
        }
      });
      for (const label of labels) {
        if (!ids.has(label)) {
          befunde.push({
            regel: "fussnoten",
            datei: seite.datei,
            meldung: `Fußnote [^${label}] hat keine passende sources[].id`,
          });
        }
      }
    }
    return befunde;
  },
};
