// Adapter für Fotos (Flipcharts, Moderationswände, Skizzen): Ein Bild ist eine Stelle `Bild 1`.
// Den Text liefert nicht das Skript, sondern der Agent: Er sieht das Bild an und legt seine
// Transkription mit `./brain transkription` neben der Fassung ab. Der Auszug enthält sie unter der Stelle,
// damit `pruefen` (Regeln `stellen`, `woertlich`) Belege auf das Bild prüfen kann.
import type { Adapter } from "../adapter.ts";
import { stellenmarke } from "../adapter.ts";

export const bild: Adapter = {
  name: "bild",
  version: 1,
  endungen: [".jpg", ".jpeg", ".png", ".jfif"],
  transkription: true,
  auszug(_inhalt, fassung) {
    const kopf = [
      stellenmarke("Bild", "1"),
      "",
      `Bild: \`${fassung.datei}\``,
      `Transkription: \`${fassung.transkriptionsDatei}\``,
      "",
    ];
    const rumpf =
      fassung.transkription?.trim() ||
      "_Noch keine Transkription._ Bild ansehen, Text wörtlich abschreiben und mit " +
        `\`./brain transkription ${fassung.datei} <datei>\` ablegen.`;
    return [...kopf, rumpf, ""].join("\n");
  },
};
