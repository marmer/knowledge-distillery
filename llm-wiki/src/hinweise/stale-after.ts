// Hinweis: Das Verfallsdatum (`stale_after`) einer Seite ist erreicht. Überfällig heißt neu prüfen, nicht falsch.
// Gilt bewusst für jede Seite (auch arc42), nicht nur Inhaltsseiten: ein Verfallsdatum kann jede Seite tragen.
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { verfall } from "../wiki/verfall.ts";

export const staleAfter: Hinweissuche = {
  name: "stale-after",
  finde({ seiten }) {
    const jetzt = Date.now();
    const befunde: Hinweis[] = [];
    for (const seite of seiten) {
      const v = verfall(seite.frontmatter);
      if (v.art === "gesetzt" && jetzt >= v.zeit)
        befunde.push({
          regel: "stale-after",
          datei: seite.datei,
          meldung: `Verfallsdatum ${new Date(v.zeit).toISOString()} erreicht. Aussagen neu prüfen (überfällig heißt nicht falsch).`,
        });
    }
    return befunde;
  },
};
