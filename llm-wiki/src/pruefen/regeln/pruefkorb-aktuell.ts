// Regel: content/pruefkorb.md entspricht den Marken der Seiten, wie `./brain aufbereiten` sie sammeln würde (ADR 0004).
import { existsSync, readFileSync } from "node:fs";
import type { Regel } from "../regel.ts";
import { PRUEFKORB, pruefkorbRumpf, rumpfVon } from "../../wiki/pruefkorb.ts";
import { absolut } from "../../wurzel.ts";

export const pruefkorbAktuell: Regel = {
  name: "pruefkorb-aktuell",
  pruefe({ wurzel }) {
    const pfad = absolut(wurzel, PRUEFKORB);
    const melde = (meldung: string) => [{ regel: "pruefkorb-aktuell", datei: PRUEFKORB, meldung }];
    if (!existsSync(pfad)) return melde("Prüfkorb fehlt; ./brain aufbereiten ausführen");
    if (rumpfVon(readFileSync(pfad, "utf8")) !== pruefkorbRumpf(wurzel)) {
      return melde("Prüfkorb ist veraltet; ./brain aufbereiten ausführen");
    }
    return [];
  },
};
