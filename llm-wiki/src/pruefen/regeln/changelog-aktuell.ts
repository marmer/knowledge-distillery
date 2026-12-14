// Regel: CHANGELOG.md entspricht changelog-daten.json, wie `./brain aufbereiten` ihn erzeugen würde.
// Ohne Eingabedatei gibt es keinen Changelog und keinen Befund.
import { existsSync, readFileSync } from "node:fs";
import { Abbruch } from "../../abbruch.ts";
import type { Regel } from "../regel.ts";
import { CHANGELOG, erwarteterChangelog } from "../../wiki/changelog.ts";
import { absolut } from "../../wurzel.ts";

export const changelogAktuell: Regel = {
  name: "changelog-aktuell",
  pruefe({ wurzel }) {
    const melde = (meldung: string) => [{ regel: "changelog-aktuell", datei: CHANGELOG, meldung }];
    let erwartet: string | null;
    try {
      erwartet = erwarteterChangelog(wurzel);
    } catch (fehler) {
      if (fehler instanceof Abbruch) return melde(fehler.message);
      throw fehler;
    }
    if (erwartet === null) return [];
    const pfad = absolut(wurzel, CHANGELOG);
    if (!existsSync(pfad)) return melde("Changelog fehlt; ./brain aufbereiten ausführen");
    if (readFileSync(pfad, "utf8") !== erwartet) return melde("Changelog ist veraltet; ./brain aufbereiten ausführen");
    return [];
  },
};
