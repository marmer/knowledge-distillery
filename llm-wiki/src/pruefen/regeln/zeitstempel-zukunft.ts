// Regel: generated.at und verified[].at liegen nicht in der Zukunft.
// Zeiten werden gemessen (date -u), nicht geschätzt; eine geschätzte Zeit fällt so auf.
// TOLERANZ fängt kleine Uhrabweichungen zwischen Rechner und Container ab.
import type { Befund, Regel } from "../regel.ts";
import { zeitText, zeitwert } from "../../wiki/zeit.ts";

const TOLERANZ_MS = 5 * 60_000;

export const zeitstempelZukunft: Regel = {
  name: "zeitstempel-zukunft",
  pruefe({ seiten }) {
    const grenze = Date.now() + TOLERANZ_MS;
    const befunde: Befund[] = [];
    const melde = (datei: string, feld: string, wert: unknown) =>
      befunde.push({
        regel: "zeitstempel-zukunft",
        datei,
        meldung: `${feld} (${zeitText(wert)}) liegt in der Zukunft. Zeit mit \`date -u\` messen statt schätzen.`,
      });
    for (const seite of seiten) {
      const fm = seite.frontmatter;
      const erzeugt = (fm?.generated as Record<string, unknown> | undefined)?.at;
      if (zeitwert(erzeugt) > grenze) melde(seite.datei, "generated.at", erzeugt);
      if (!Array.isArray(fm?.verified)) continue;
      for (const eintrag of fm.verified as Record<string, unknown>[]) {
        if (zeitwert(eintrag?.at) > grenze) melde(seite.datei, "verified.at", eintrag.at);
      }
    }
    return befunde;
  },
};
