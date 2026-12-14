// Hinweis: Das Register nennt einen externen Namen (extern:<name>…), der in .local/externe-quellen.txt
// dieses Rechners nicht eingetragen ist (z. B. nach einem Rechnerwechsel). Dann ist die Änderungserkennung
// für diese Quelle still außer Kraft (#320).
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { EXTERNE_QUELLEN, ladeEintraege } from "../quellen/extern.ts";
import { type Quelle, externerName, ladeRegister } from "../quellen/register.ts";

const REGEL = "herkunft-nicht-aufloesbar";

export const herkunftNichtAufloesbar: Hinweissuche = {
  name: REGEL,
  finde({ wurzel }) {
    const bekannt = new Set(ladeEintraege(wurzel).map((e) => e.name));
    return ladeRegister(wurzel)
      .quellen.map((q) => ({ q, name: externerName(q.pfad) }))
      .filter((e): e is { q: Quelle; name: string } => e.name !== null && !bekannt.has(e.name))
      .map(
        ({ q, name }): Hinweis => ({
          regel: REGEL,
          datei: q.pfad,
          meldung: `Herkunft hier nicht auflösbar: Quelle „${q.id}“ gehört zum Namen „${name}“, der auf diesem Rechner nicht in ${EXTERNE_QUELLEN} steht. Eintrag mit demselben Namen anlegen (Pfad dieses Rechners), dann ./brain fassungen --extern --nur-zuordnen.`,
        }),
      );
  },
};
