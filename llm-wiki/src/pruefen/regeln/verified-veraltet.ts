// Regel: Ein verified-Eintrag gilt nur für den Stand, den die Kuratierenden geprüft haben.
// Liegt sein `at` vor `generated.at`, wurde die Seite danach neu erzeugt (z. B. durch eine neue Fassung):
// Der Eintrag ist veraltet und muss entfernt werden (die Prüfung bleibt in der Git-Historie).
import type { Befund, Regel } from "../regel.ts";
import { istInhaltsseite } from "../../wiki/seiten.ts";
import { zeitwert } from "../../wiki/zeit.ts";
import { wertText } from "../../wiki/wert.ts";

export const verifiedVeraltet: Regel = {
  name: "verified-veraltet",
  pruefe({ seiten }) {
    const befunde: Befund[] = [];
    for (const seite of seiten.filter(istInhaltsseite)) {
      const fm = seite.frontmatter;
      const erzeugt = zeitwert((fm?.generated as Record<string, unknown> | undefined)?.at);
      if (!Array.isArray(fm?.verified) || Number.isNaN(erzeugt)) continue;
      for (const eintrag of fm.verified as Record<string, unknown>[]) {
        const geprueft = zeitwert(eintrag?.at);
        if (Number.isNaN(geprueft)) continue; // meldet verified-form
        if (geprueft < erzeugt) {
          befunde.push({
            regel: "verified-veraltet",
            datei: seite.datei,
            meldung:
              `verified von ${wertText(eintrag?.by, "?")} (${wertText(eintrag?.at, "ohne at")}) liegt vor generated.at: ` +
              "Die Seite wurde seitdem neu erzeugt und gilt als ungeprüft. Eintrag entfernen; Kuratierende prüfen neu.",
          });
        }
      }
    }
    return befunde;
  },
};
