// Regel: `verified` ist eine Liste von `{by, at}`; `by` hat die Form `human:<kürzel>` (nur Kuratierende
// prüfen), `at` ist ein Zeitpunkt. So bleibt Geprüftes von Maschinenwerk unterscheidbar.
import type { Befund, Regel } from "../regel.ts";
import { istInhaltsseite } from "../../wiki/seiten.ts";
import { zeitwert } from "../../wiki/zeit.ts";
import { wertText } from "../../wiki/wert.ts";

const KUERZEL = /^human:[\p{L}\p{N}._-]+$/u;

const istZeit = (wert: unknown): boolean => !Number.isNaN(zeitwert(wert));

export const verifiedForm: Regel = {
  name: "verified-form",
  pruefe({ seiten }) {
    const befunde: Befund[] = [];
    for (const seite of seiten.filter(istInhaltsseite)) {
      const verified = seite.frontmatter?.verified;
      if (verified === undefined || verified === null) continue;
      const melde = (meldung: string) => befunde.push({ regel: "verified-form", datei: seite.datei, meldung });
      if (!Array.isArray(verified)) {
        melde("verified ist keine Liste von {by: human:<kürzel>, at: <Zeitpunkt>}");
        continue;
      }
      verified.forEach((eintrag: unknown, i) => {
        const { by, at } = (eintrag ?? {}) as Record<string, unknown>;
        const fehler: string[] = [];
        if (typeof by !== "string" || !KUERZEL.test(by))
          fehler.push(`by „${wertText(by)}“ hat nicht die Form human:<kürzel>`);
        if (!istZeit(at)) fehler.push("at fehlt oder ist kein Zeitpunkt (ISO 8601, gemessen mit date -u)");
        if (fehler.length)
          melde(
            `verified[${i}]: ${fehler.join("; ")}. Nur Kuratierende tragen sich ein: {by: human:<kürzel>, at: <Zeitpunkt>}`,
          );
      });
    }
    return befunde;
  },
};
