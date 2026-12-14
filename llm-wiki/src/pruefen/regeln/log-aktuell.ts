// Regel: content/log.md entspricht den Einträgen in protokoll/, wie `./brain aufbereiten` sie zusammenführen würde.
// Ein altes, noch nicht übernommenes log.md (ohne Erzeugt-Hinweis) meldet die Regel nicht; `aufbereiten` übernimmt es.
import { existsSync, readFileSync } from "node:fs";
import type { Regel } from "../regel.ts";
import { LOG, eintraege, erwartetesLog, istAltesLog } from "../../wiki/protokoll.ts";
import { absolut } from "../../wurzel.ts";

export const logAktuell: Regel = {
  name: "log-aktuell",
  pruefe({ wurzel }) {
    if (istAltesLog(wurzel) && eintraege(wurzel).length === 0) return [];
    const erwartet = erwartetesLog(wurzel);
    if (erwartet === null) return [];
    const pfad = absolut(wurzel, LOG);
    const melde = (meldung: string) => [{ regel: "log-aktuell", datei: LOG, meldung }];
    if (!existsSync(pfad)) return melde("Log fehlt; ./brain aufbereiten ausführen");
    if (readFileSync(pfad, "utf8") !== erwartet) return melde("Log ist veraltet; ./brain aufbereiten ausführen");
    return [];
  },
};
