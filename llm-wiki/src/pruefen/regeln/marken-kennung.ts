// Regel: Jede Marke trägt eine feste Kennung (W-<nr> für widerspruch, U-<nr> für unbelegt,
// vergeben mit ./brain marken-kennung). Gemeldet werden Marken ohne Kennung, Kennungen mit
// falschem Buchstaben für ihre Art und dieselbe Kennung mit abweichendem Kurztitel auf
// mehreren Seiten (Marken gleicher Kennung gehören zusammen, Schema „Marken und Prüfkorb“).
import type { Befund, Regel } from "../regel.ts";
import { alleMarken, type Marke, PRUEFZEICHEN } from "../../wiki/pruefkorb.ts";

export const markenKennung: Regel = {
  name: "marken-kennung",
  pruefe({ wurzel }): Befund[] {
    const befunde: Befund[] = [];
    const ersterTitel = new Map<string, Marke>();
    for (const m of alleMarken(wurzel)) {
      if (m.kennung === null) {
        befunde.push({
          regel: "marken-kennung",
          datei: m.seite.datei,
          meldung: `Marke ohne Kennung; ./brain marken-kennung ${m.art} ausführen und die Kennung in den Markenkopf schreiben`,
        });
        continue;
      }
      const pruefz = PRUEFZEICHEN[m.art];
      if (!m.kennung.startsWith(`${pruefz}-`)) {
        befunde.push({
          regel: "marken-kennung",
          datei: m.seite.datei,
          meldung: `Kennung ${m.kennung} passt nicht zur Art ${m.art} (erwartet: ${pruefz}-<nr>)`,
        });
        continue;
      }
      const referenz = ersterTitel.get(m.kennung);
      if (!referenz) ersterTitel.set(m.kennung, m);
      else if (referenz.titel !== m.titel) {
        befunde.push({
          regel: "marken-kennung",
          datei: m.seite.datei,
          meldung: `Marke ${m.kennung} hat einen abweichenden Titel („${m.titel}“; unter ${m.kennung} steht zuerst „${referenz.titel}“); bei doppelt vergebener Kennung (nach einem Merge): ./brain marken-umbenennen ${m.kennung} ${m.seite.datei}`,
        });
      }
    }
    return befunde;
  },
};
