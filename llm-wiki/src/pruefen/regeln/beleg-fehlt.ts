// Regel: Jede Belegeinheit (Absatz, Listenelement, Tabellenzeile) einer Fach- oder Quellenseite trägt
// eine Fußnote (Schema, „Belegabdeckung“). Ausnahmen und Seitentypen: wiki/belegeinheiten.ts.
// Eine Meldung je Fundstelle; ob die Fußnote die Aussage trägt, prüft der Agent beim Ingest.
import type { Befund, Regel } from "../regel.ts";
import { belegeinheiten } from "../../wiki/belegeinheiten.ts";

export const belegFehlt: Regel = {
  name: "beleg-fehlt",
  pruefe({ seiten }) {
    return seiten.flatMap((seite) =>
      belegeinheiten(seite)
        .filter((e) => !e.belegt)
        .map(
          (e): Befund => ({
            regel: "beleg-fehlt",
            datei: seite.datei,
            meldung: `Zeile ${e.zeile} (${e.art}) hat keine Fußnote: „${e.text}“. Beleg ergänzen, Aussage streichen oder als [!unbelegt] markieren; reine Einordnung unter ## Überblick, Bewertung unter ## Einschätzung.`,
          }),
        ),
    );
  },
};
