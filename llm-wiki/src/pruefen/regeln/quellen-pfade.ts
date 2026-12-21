// Regel: Jede Quelle in `sources` hat eine `resource`; lokale Pfade (relativ zur Wurzel,
// z. B. raw/fassungen/…) müssen erreichbar sein. URLs werden nicht geprüft. Ist die resource
// eine registrierte Fassung, entscheidet allein der Lese-Seam (Spec #195, Ticket #204):
// istFassungErreichbar deckt Kopie (Datei in raw/) und Referenz (externes Original auflösbar)
// ab — sonst meldet die Regel „nicht auflösbar“ mit dem Hinweis auf --materialisieren.
import { existsSync } from "node:fs";
import type { Befund, Regel } from "../regel.ts";
import { istFassungErreichbar } from "../../quellen/fassung.ts";
import { type Quelle, ablageDer, ladeRegister } from "../../quellen/register.ts";
import { istInhaltsseite } from "../../wiki/seiten.ts";
import { absolut } from "../../wurzel.ts";

const MIT_SCHEMA = /^[a-z][a-z0-9+.-]*:/i;

export const quellenPfade: Regel = {
  name: "quellen-pfade",
  pruefe({ wurzel, seiten }) {
    const register = ladeRegister(wurzel);
    const befunde: Befund[] = [];
    for (const seite of seiten.filter(istInhaltsseite)) {
      const sources = seite.frontmatter?.sources;
      if (!Array.isArray(sources)) continue; // meldet die Regel frontmatter
      sources.forEach((quelle, i) => {
        const melde = (meldung: string) => befunde.push({ regel: "quellen-pfade", datei: seite.datei, meldung });
        const resource = (quelle as { resource?: unknown } | null)?.resource;
        if (typeof resource !== "string" || resource.trim() === "") {
          melde(`sources[${i}] ohne resource`);
          return;
        }
        if (MIT_SCHEMA.test(resource)) return;
        const pfad = resource.replace(/^\/+/, "");
        const fassung = register.quellen.flatMap((q) => q.fassungen).find((f) => f.datei === pfad);
        if (fassung) {
          const quelleDerFassung = register.quellen.find((q: Quelle) => q.fassungen.includes(fassung))!;
          // Erreichbarkeit allein über den Lese-Seam: Kopie (Datei in raw/) wie Referenz (externes Original).
          if (!istFassungErreichbar(wurzel, register, fassung)) {
            melde(
              `sources[${i}].resource ist als ${ablageDer(fassung)} erfasst, aber nicht auflösbar ` +
                `(Fassung nicht erreichbar, Hinweis „herkunft-nicht-aufloesbar“): ${resource}. ` +
                `Ggf. ./brain fassungen --materialisieren ${quelleDerFassung.id} legt die Bytes als Kopie nach raw/.`,
            );
          }
          return;
        }
        if (!existsSync(absolut(wurzel, pfad))) {
          melde(`sources[${i}].resource existiert nicht: ${resource}`);
        }
      });
    }
    return befunde;
  },
};
