// Regel: `status` hat einen OKF-Wert, und `superseded_by` zeigt auf eine vorhandene Seite.
// Prüft jede Seite, nicht nur Inhaltsseiten: ein falscher Wert ist überall ein Fehler. Die Hinweise zur Ablösung (hinweise/abloesung.ts) betrachten nur Inhaltsseiten.
import type { Befund, Regel } from "../regel.ts";
import { STATUSWERTE, nachfolgerVon, statusVon } from "../../wiki/abloesung.ts";
import { zielDatei } from "../../wiki/verweise.ts";

export const abloesungForm: Regel = {
  name: "abloesung-form",
  pruefe({ wurzel, seiten }) {
    const befunde: Befund[] = [];
    for (const seite of seiten) {
      const status = statusVon(seite);
      if (status !== null && !(STATUSWERTE as readonly string[]).includes(status))
        befunde.push({
          regel: "status-wert",
          datei: seite.datei,
          meldung: `status „${status}“ ist unbekannt (erlaubt: ${STATUSWERTE.join(", ")}).`,
        });
      const nachfolger = nachfolgerVon(seite);
      if (nachfolger !== null && zielDatei(wurzel, nachfolger, seite.ordner) === null)
        befunde.push({
          regel: "superseded-by-ziel",
          datei: seite.datei,
          meldung: `superseded_by „${nachfolger}“ zeigt auf keine vorhandene Seite (Pfad mit führendem / ab content/).`,
        });
    }
    return befunde;
  },
};
