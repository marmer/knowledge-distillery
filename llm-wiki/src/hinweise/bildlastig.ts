// Hinweis: Eine Folie oder PDF-Seite besteht vor allem aus einem Bild (Bild und kaum eigener Text, auch wenn
// eine Fußzeile oder Seitenzahl Text liefert) und hat keine Transkription. Ihr Inhalt fehlt sonst still im Wiki.
// Geprüft wird die jüngste Fassung jeder Quelle. Abhilfe: ansehen, abschreiben, `./brain transkription`
// (Schema, „Bilder und Transkription“); `./brain auszug` meldet die Stellen zusätzlich direkt.
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { bildlastigOffen } from "../auszug/bildlastig.ts";
import { ladeRegister, letzteFassung } from "../quellen/register.ts";

const REGEL = "bildlastig";

export const bildlastig: Hinweissuche = {
  name: REGEL,
  async finde({ wurzel }) {
    const hinweise: Hinweis[] = [];
    for (const quelle of ladeRegister(wurzel).quellen) {
      const fassung = letzteFassung(quelle);
      if (!fassung) continue;
      const offen = await bildlastigOffen(wurzel, fassung);
      if (offen) hinweise.push({ regel: REGEL, datei: fassung.datei, meldung: offen.meldung });
    }
    return hinweise;
  },
};
