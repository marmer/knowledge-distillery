// Regel: Jede Inhaltsseite ist ein OKF-0.3-Concept mit den Pflichtfeldern des Schemas.
import type { Befund, Regel } from "../regel.ts";
import { istInhaltsseite } from "../../wiki/seiten.ts";

const TEXTFELDER = ["type", "title", "description"] as const;

export const frontmatter: Regel = {
  name: "frontmatter",
  pruefe({ seiten }) {
    const befunde: Befund[] = [];
    for (const seite of seiten.filter(istInhaltsseite)) {
      const melde = (meldung: string) => befunde.push({ regel: "frontmatter", datei: seite.datei, meldung });
      if (seite.frontmatterFehler) {
        melde(seite.frontmatterFehler);
        continue;
      }
      const fm = seite.frontmatter;
      if (!fm) {
        melde("Frontmatter fehlt (Pflichtfelder: type, title, description, sources, generated)");
        continue;
      }
      for (const feld of TEXTFELDER) {
        if (typeof fm[feld] !== "string" || fm[feld].trim() === "") melde(`Pflichtfeld fehlt oder ist leer: ${feld}`);
      }
      if (!Array.isArray(fm.sources)) melde("Pflichtfeld fehlt oder ist keine Liste: sources");
      const generated = fm.generated as Record<string, unknown> | undefined;
      if (!generated || typeof generated !== "object" || !generated.by || !generated.at) {
        melde("Pflichtfeld fehlt oder unvollständig: generated (by, at)");
      }
    }
    return befunde;
  },
};
