// Hinweis: Eine Quellenseite wurde unter einem älteren Ziel-Stand ingestiert als dem der Ziel-Seite
// (Stand kleiner) oder trägt keinen Vermerk. Dann ist offen, ob sie zum heutigen Ziel passt;
// der Agent prüft das beim Lint bzw. per Nach-Ingest (Schema, „Ziel-Seite“ und „Quellenseite“).
// Ohne Ziel-Seite gibt es nichts zu vergleichen; eine Ziel-Seite ohne gültigen Stand wird selbst gemeldet.
// Ein ungültiger oder zu hoher Vermerk ist ein Befund von pruefen (Regel ziel-stand-vermerk).
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { felder } from "../felder.ts";
import { quellenseiten, zielSeite, zielStand } from "../wiki/ziel-stand.ts";

const REGEL = "ziel-stand-veraltet";

export const zielStandVeraltet: Hinweissuche = {
  name: REGEL,
  finde({ seiten }) {
    const ziel = zielSeite(seiten);
    if (!ziel) return [];
    const aktuell = zielStand(ziel);
    if (aktuell === undefined) {
      return [
        {
          regel: REGEL,
          datei: ziel.datei,
          meldung: `Ziel-Seite ohne gültigen Stand (${felder.zielStand}: ganze Zahl ab 1). Mit dem Skill brain-ziel setzen.`,
        },
      ];
    }
    const befunde: Hinweis[] = [];
    for (const quelle of quellenseiten(seiten)) {
      const vermerk = zielStand(quelle);
      if (vermerk !== undefined && vermerk >= aktuell) continue;
      befunde.push({
        regel: REGEL,
        datei: quelle.datei,
        meldung:
          vermerk === undefined
            ? `Quellenseite ohne Vermerk ${felder.zielStand}; die Ziel-Seite hat Stand ${aktuell}. Quelle gegen das aktuelle Ziel prüfen (Nach-Ingest) und Vermerk setzen.`
            : `Ingestiert unter Ziel-Stand ${vermerk}, die Ziel-Seite hat Stand ${aktuell}. Quelle gegen das aktuelle Ziel prüfen (Nach-Ingest) und Vermerk erhöhen.`,
      });
    }
    return befunde;
  },
};
