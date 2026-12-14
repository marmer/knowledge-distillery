// Hinweis: Das Deckungsurteil eines arc42-Kapitels ist möglicherweise veraltet, weil Seiten des Kapitels
// nach dem Urteil neu erzeugt wurden (generated.at später als deckung.at). Kein Befund: Der Agent
// beurteilt das Kapitel mit dem Skill brain-arc42 neu (Schema, „Bereich arc42“).
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { KAPITEL, kapitelUrteil } from "../wiki/arc42.ts";

export const deckungVeraltet: Hinweissuche = {
  name: "deckung-veraltet",
  finde({ seiten }) {
    const befunde: Hinweis[] = [];
    for (const kapitel of KAPITEL) {
      const u = kapitelUrteil(seiten, kapitel);
      if (!u || u.neuere.length === 0) continue;
      befunde.push({
        regel: "deckung-veraltet",
        datei: u.urteil.datei,
        meldung: `Deckungsurteil (${u.urteil.stand}) für Kapitel ${kapitel.nr} ${kapitel.titel} ist älter als: ${u.neuere.map((s) => s.datei).join(", ")}. Kapitel mit dem Skill brain-arc42 neu beurteilen.`,
      });
    }
    return befunde;
  },
};
