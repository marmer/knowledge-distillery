// Regel: Jeder Beleg auf eine Fassung nennt eine Stelle (Feld stelle), und der Auszug dieser
// Fassung hat dafür eine Stellenmarke. Fehlt der Auszug, wird er erzeugt (er ist nicht versioniert).
import { felder } from "../../felder.ts";
import { type Befund, type Regel, laufVon } from "../regel.ts";
import { ladeStellen, textDerStelle } from "../../auszug/stellen.ts";
import { ladeRegister } from "../../quellen/register.ts";
import { belegeAufFassungen } from "../../wiki/belege.ts";
import { istInhaltsseite } from "../../wiki/seiten.ts";

export const stellen: Regel = {
  name: "stellen",
  async pruefe(wiki) {
    const { wurzel, seiten } = wiki;
    const lauf = laufVon(wiki);
    const register = ladeRegister(wurzel);
    const befunde: Befund[] = [];
    for (const seite of seiten.filter(istInhaltsseite)) {
      const melde = (meldung: string) => befunde.push({ regel: "stellen", datei: seite.datei, meldung });
      for (const beleg of belegeAufFassungen(wurzel, register, seite.frontmatter?.sources)) {
        if (!beleg.stelle) {
          melde(`Beleg ${beleg.id} ohne ${felder.stelle} (Stelle aus der Stellenmarke des Auszugs)`);
          continue;
        }
        let text: string | null;
        try {
          text = textDerStelle(await ladeStellen(lauf, beleg.resource), beleg.stelle);
        } catch (error) {
          melde(`Beleg ${beleg.id}: Auszug von ${beleg.resource} nicht erzeugbar: ${(error as Error).message}`);
          continue;
        }
        if (text === null) {
          melde(`Beleg ${beleg.id}: Stelle „${beleg.stelle}“ fehlt im Auszug von ${beleg.resource}`);
        }
      }
    }
    return befunde;
  },
};
