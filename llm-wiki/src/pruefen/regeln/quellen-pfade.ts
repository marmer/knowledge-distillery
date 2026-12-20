// Regel: Jede Quelle in `sources` hat eine `resource`; lokale Pfade (relativ zur Wurzel,
// z. B. raw/fassungen/…) müssen erreichbar sein. URLs werden nicht geprüft. Ist die resource
// eine registrierte Fassung, entscheidet der Lese-Seam (Spec #195): Eine Kopie muss in raw/
// liegen; eine Referenz-Fassung muss on-demand über ihr externes Original auflösbar sein —
// sonst meldet die Regel „nicht auflösbar“ mit dem Hinweis auf --materialisieren (Ticket #199).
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
          if (ablageDer(fassung) === "kopie") {
            if (!existsSync(absolut(wurzel, pfad))) {
              melde(`sources[${i}].resource existiert nicht: ${resource}`);
            }
            return;
          }
          // Referenz-/Inhalt-Fassung: Erreichbarkeit über den Lese-Seam (externes Original, Prüfsumme).
          if (!istFassungErreichbar(wurzel, register, fassung)) {
            melde(
              `sources[${i}].resource ist als ${ablageDer(fassung)} erfasst, aber nicht auflösbar ` +
                `(Hinweis „herkunft-nicht-aufloesbar“): ${resource}. Sobald das Original wieder erreichbar ist, ` +
                `./brain fassungen --materialisieren ${quelleDerFassung.id} legt die Bytes als Kopie nach raw/.`,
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
