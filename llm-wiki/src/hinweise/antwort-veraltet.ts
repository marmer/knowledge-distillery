// Hinweis: Eine Antwortseite ist möglicherweise veraltet, wenn eine Seite, auf die sie verweist
// (ihre Grundlage), nach ihr neu erzeugt wurde (generated.at später). Der Agent prüft dann, ob die Antwort noch stimmt.
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { SEITENTYP, istInhaltsseite, seitenVomTyp, type Seite } from "../wiki/seiten.ts";
import { verweiseDerSeite } from "../wiki/verweise.ts";
import { zeitwert } from "../wiki/zeit.ts";

function erzeugt(seite: Seite | undefined): number {
  return zeitwert((seite?.frontmatter?.generated as Record<string, unknown> | undefined)?.at);
}

export const antwortVeraltet: Hinweissuche = {
  name: "antwort-veraltet",
  finde({ wurzel, seiten }) {
    const nachDatei = new Map(seiten.map((s) => [s.datei, s]));
    const befunde: Hinweis[] = [];
    for (const antwort of seitenVomTyp(seiten, SEITENTYP.antwort)) {
      const stand = erzeugt(antwort);
      if (Number.isNaN(stand)) continue;
      const neuer = new Set<string>();
      for (const v of verweiseDerSeite(wurzel, antwort)) {
        if (v.art !== "seite" || v.datei === antwort.datei) continue;
        const ziel = nachDatei.get(v.datei);
        if (ziel && istInhaltsseite(ziel) && erzeugt(ziel) > stand) neuer.add(v.datei);
      }
      if (neuer.size > 0) {
        befunde.push({
          regel: "antwort-veraltet",
          datei: antwort.datei,
          meldung: `Grundlage seit der Antwort neu erzeugt: ${[...neuer].join(", ")}. Antwort prüfen und ggf. neu schreiben.`,
        });
      }
    }
    return befunde;
  },
};
