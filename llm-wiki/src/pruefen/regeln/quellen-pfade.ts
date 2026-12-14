// Regel: Jede Quelle in `sources` hat eine `resource`; lokale Pfade (relativ zur Wurzel,
// z. B. raw/fassungen/…) müssen existieren. URLs werden nicht geprüft.
import { existsSync } from "node:fs";
import type { Befund, Regel } from "../regel.ts";
import { istInhaltsseite } from "../../wiki/seiten.ts";
import { absolut } from "../../wurzel.ts";

const MIT_SCHEMA = /^[a-z][a-z0-9+.-]*:/i;

export const quellenPfade: Regel = {
  name: "quellen-pfade",
  pruefe({ wurzel, seiten }) {
    const befunde: Befund[] = [];
    for (const seite of seiten.filter(istInhaltsseite)) {
      const sources = seite.frontmatter?.sources;
      if (!Array.isArray(sources)) continue; // meldet die Regel frontmatter
      sources.forEach((quelle, i) => {
        const melde = (meldung: string) => befunde.push({ regel: "quellen-pfade", datei: seite.datei, meldung });
        const resource = (quelle as { resource?: unknown } | null)?.resource;
        if (typeof resource !== "string" || resource.trim() === "") {
          melde(`sources[${i}] ohne resource`);
        } else if (!MIT_SCHEMA.test(resource) && !existsSync(absolut(wurzel, resource.replace(/^\/+/, "")))) {
          melde(`sources[${i}].resource existiert nicht: ${resource}`);
        }
      });
    }
    return befunde;
  },
};
