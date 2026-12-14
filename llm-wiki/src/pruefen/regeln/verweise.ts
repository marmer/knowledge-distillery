// Regel: Jeder Verweis (Standard-Markdown-Link) auf eine Wiki-Seite zeigt auf etwas, das existiert.
// Auflösung wie in der Oberfläche (siehe wiki/verweise.ts).
import type { Befund, Regel } from "../regel.ts";
import { verweiseDerSeite } from "../../wiki/verweise.ts";

export const verweise: Regel = {
  name: "verweise",
  pruefe({ wurzel, seiten }) {
    const befunde: Befund[] = [];
    for (const seite of seiten) {
      for (const v of verweiseDerSeite(wurzel, seite)) {
        if (v.art === "verlaesst") {
          befunde.push({ regel: "verweise", datei: seite.datei, meldung: `Verweis verlässt content/: ${v.url}` });
        } else if (v.art === "leer") {
          befunde.push({ regel: "verweise", datei: seite.datei, meldung: `Verweis ins Leere: ${v.url}` });
        }
      }
    }
    return befunde;
  },
};
