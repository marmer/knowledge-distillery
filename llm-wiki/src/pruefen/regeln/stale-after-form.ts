// Regel: `stale_after` ist ein Zeitpunkt (RFC 3339) oder ein Datum. Ein nicht lesbarer Wert gilt nie als frisch (OKF §5.5).
import type { Befund, Regel } from "../regel.ts";
import { verfall } from "../../wiki/verfall.ts";

export const staleAfterForm: Regel = {
  name: "stale-after-form",
  pruefe({ seiten }) {
    const befunde: Befund[] = [];
    for (const seite of seiten) {
      const v = verfall(seite.frontmatter);
      if (v.art === "unlesbar")
        befunde.push({
          regel: "stale-after-form",
          datei: seite.datei,
          meldung: `stale_after „${v.wert}“ ist kein Zeitpunkt (RFC 3339, z. B. 2027-01-01 oder 2027-01-01T00:00:00Z). Wert korrigieren oder entfernen; ein Verfallsdatum wird nie erfunden.`,
        });
    }
    return befunde;
  },
};
