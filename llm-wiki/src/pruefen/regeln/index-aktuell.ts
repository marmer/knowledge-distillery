// Regel: Jede index.md entspricht dem, was `./brain aufbereiten` erzeugen würde (ADR 0004).
import { existsSync, readFileSync } from "node:fs";
import type { Befund, Regel } from "../regel.ts";
import { erwarteteIndizes, veralteteTeilIndizes } from "../../wiki/indizes.ts";
import { absolut } from "../../wurzel.ts";

export const indexAktuell: Regel = {
  name: "index-aktuell",
  pruefe({ wurzel }) {
    const befunde: Befund[] = [];
    for (const [datei, erwartet] of erwarteteIndizes(wurzel)) {
      const pfad = absolut(wurzel, datei);
      if (!existsSync(pfad)) {
        befunde.push({ regel: "index-aktuell", datei, meldung: "Index fehlt; ./brain aufbereiten ausführen" });
      } else if (readFileSync(pfad, "utf8") !== erwartet) {
        befunde.push({ regel: "index-aktuell", datei, meldung: "Index ist veraltet; ./brain aufbereiten ausführen" });
      }
    }
    for (const datei of veralteteTeilIndizes(wurzel)) {
      befunde.push({
        regel: "index-aktuell",
        datei,
        meldung: "Unter-Index wird nicht mehr gebraucht; ./brain aufbereiten ausführen",
      });
    }
    return befunde;
  },
};
