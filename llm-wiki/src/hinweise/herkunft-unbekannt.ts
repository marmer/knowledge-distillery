// Hinweis: Die Herkunft einer Quelle ist unbekannt, wenn sie im Quellenregister nicht auf ein
// Original in einer externen Quelle zeigt (pfad „extern:…“), sondern nur als Kopie in raw/ erfasst ist.
// Dann lassen sich spätere Änderungen am Original nicht erkennen (Schema, „Externe Quellen“).
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { istExtern, ladeRegister } from "../quellen/register.ts";

const REGEL = "herkunft-unbekannt";

export const herkunftUnbekannt: Hinweissuche = {
  name: REGEL,
  finde({ wurzel }) {
    return ladeRegister(wurzel)
      .quellen.filter((q) => !istExtern(q.pfad))
      .map(
        (q): Hinweis => ({
          regel: REGEL,
          datei: q.pfad,
          meldung: `Quelle „${q.id}“ ist nur als Kopie erfasst, ihr Original ist unbekannt. Ordner mit dem Original in .local/externe-quellen.txt eintragen und ./brain fassungen --extern --nur-zuordnen ausführen.`,
        }),
      );
  },
};
