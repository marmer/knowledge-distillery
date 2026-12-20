// Hinweis: Die Herkunft einer Quelle ist hier nicht auflösbar — entweder fehlt der externe Name
// (extern:<name>…) in .local/externe-quellen.txt dieses Rechners (z. B. nach einem Rechnerwechsel)
// oder das eingetragene Original ist derzeit nicht erreichbar bzw. weicht in der Prüfsumme ab
// (Spec #195). Dann ist die Änderungserkennung für diese Quelle außer Kraft, und Referenz-Fassungen
// der Quelle lassen sich nicht lesen; ./brain fassungen --materialisieren <id> rettet eine solche
// Fassung als Kopie nach raw/ (Ticket #199).
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { istFassungErreichbar } from "../quellen/fassung.ts";
import { EXTERNE_QUELLEN, ladeEintraege } from "../quellen/extern.ts";
import { ablageDer, externerName, istExtern, ladeRegister } from "../quellen/register.ts";

const REGEL = "herkunft-nicht-aufloesbar";

export const herkunftNichtAufloesbar: Hinweissuche = {
  name: REGEL,
  finde({ wurzel }) {
    const register = ladeRegister(wurzel);
    const bekannt = new Set(ladeEintraege(wurzel).map((e) => e.name));
    return register.quellen
      .map((q) => ({ q, name: externerName(q.pfad) }))
      .flatMap(({ q, name }): Hinweis[] => {
        if (name === null) return [];
        if (!bekannt.has(name)) {
          return [
            {
              regel: REGEL,
              datei: q.pfad,
              meldung: `Herkunft hier nicht auflösbar: Quelle „${q.id}“ gehört zum Namen „${name}“, der auf diesem Rechner nicht in ${EXTERNE_QUELLEN} steht. Eintrag mit demselben Namen anlegen (Pfad dieses Rechners), dann ./brain fassungen --extern --nur-zuordnen.`,
            },
          ];
        }
        // Name eingetragen, aber eine Referenz-Fassung ist derzeit nicht erreichbar (Original fehlt
        // oder Prüfsumme weicht ab): melden, damit die Kuratierenden sie materialisieren können.
        if (!istExtern(q.pfad)) return [];
        const unerreichbar = q.fassungen.filter(
          (f) => ablageDer(f) !== "kopie" && !istFassungErreichbar(wurzel, register, f),
        );
        if (unerreichbar.length === 0) return [];
        return [
          {
            regel: REGEL,
            datei: q.pfad,
            meldung: `Herkunft hier nicht auflösbar: ${unerreichbar.length} Referenz-Fassung(en) der Quelle „${q.id}“ (z. B. ${unerreichbar[0].datei}) sind derzeit nicht erreichbar — das Original in ${EXTERNE_QUELLEN} fehlt oder weicht in der Prüfsumme ab. Sobald es wieder erreichbar ist: ./brain fassungen --materialisieren ${q.id} legt die Bytes als Kopie nach raw/.`,
          },
        ];
      });
  },
};
