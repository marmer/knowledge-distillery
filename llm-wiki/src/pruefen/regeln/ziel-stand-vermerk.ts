// Regel: Der Vermerk zielStand (felder.ts) einer Quellenseite ist, wenn vorhanden, eine ganze Zahl ab 1
// und nicht größer als der Stand der Ziel-Seite. Ein zu hoch gesetzter Vermerk (etwa beim Nach-Ingest)
// würde eine spätere Zieländerung verdecken. Ein fehlender Vermerk ist nur ein Hinweis (ziel-stand-veraltet).
import type { Befund, Regel } from "../regel.ts";
import type { Seite } from "../../wiki/seiten.ts";
import { felder } from "../../felder.ts";
import { quellenseiten, zielSeite, zielStand } from "../../wiki/ziel-stand.ts";
import { wertText } from "../../wiki/wert.ts";

const REGEL = "ziel-stand-vermerk";

export const zielStandVermerk: Regel = {
  name: REGEL,
  pruefe({ seiten }) {
    const aktuell = zielStand(zielSeite(seiten));
    const befunde: Befund[] = [];
    for (const quelle of quellenseiten(seiten)) {
      const meldung = fehlerImVermerk(quelle, aktuell);
      if (meldung) befunde.push({ regel: REGEL, datei: quelle.datei, meldung });
    }
    return befunde;
  },
};

/** Meldung zu einem ungültigen oder zu hohen Vermerk; undefined, wenn er fehlt oder passt. */
function fehlerImVermerk(quelle: Seite, aktuell: number | undefined): string | undefined {
  const roh = quelle.frontmatter?.[felder.zielStand];
  if (roh === undefined) return undefined;
  const vermerk = zielStand(quelle);
  if (vermerk === undefined)
    return `${felder.zielStand} (${wertText(roh, roh === null ? "null" : "Liste oder Objekt")}) ist keine ganze Zahl ab 1.`;
  if (aktuell !== undefined && vermerk > aktuell) {
    return `${felder.zielStand} (${vermerk}) ist größer als der Stand der Ziel-Seite (${aktuell}). Beim Ingest und Nach-Ingest den Stand der Ziel-Seite übernehmen.`;
  }
  return undefined;
}
