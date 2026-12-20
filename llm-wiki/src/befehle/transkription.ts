// ./brain transkription <fassung|quelle> <datei>: legt die Transkription eines Bildes, die der Agent
// geschrieben hat (bei Folien und PDF-Seiten je Stelle, mit Marken `[Stelle: Folie 3]`), versioniert neben der
// Fassung ab (raw/fassungen/<quelle>/<prüfsumme12>.transkription.md).
// Danach enthält der Auszug der Fassung den Text, und Belege auf das Bild sind prüfbar.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { adapterFuer, transkriptionsDatei } from "../auszug/adapter.ts";
import { erzeugeAuszug } from "../auszug/erzeugen.ts";
import { absolut } from "../wurzel.ts";
import { finde } from "./auszug.ts";

export async function transkription(wurzel: string, argumente: string[]): Promise<number> {
  if (argumente.length !== 2) throw new Abbruch("Aufruf: ./brain transkription <fassung|quelle> <datei>");
  const { quelle, fassung } = finde(wurzel, argumente[0]);
  const adapter = adapterFuer(extname(fassung.datei));
  if (!adapter?.transkription && !adapter?.transkriptionJeStelle) {
    throw new Abbruch(`Die Fassung ${fassung.datei} braucht keine Transkription (nur Bilder, Folien und PDF-Seiten).`);
  }
  const datei = absolut(wurzel, argumente[1]);
  if (!existsSync(datei)) throw new Abbruch(`Datei nicht gefunden: ${argumente[1]}`);
  const text = readFileSync(datei, "utf8");
  if (adapter.transkription && /^\[Stelle: .*\]$/m.test(text)) {
    throw new Abbruch(
      "Die Transkription enthält Stellenmarken [Stelle: …]. Das Bild ist selbst eine Stelle: " +
        "die Zeilen [Stelle: …] aus der Transkription streichen und den Befehl erneut aufrufen.",
    );
  }

  const ablage = absolut(wurzel, transkriptionsDatei(fassung.datei));
  const vorher = existsSync(ablage) ? readFileSync(ablage, "utf8") : null;
  // Liegen die Fassungs-Bytes nur extern, existiert der Ordner der Fassung in raw/ nicht (Spec #195):
  mkdirSync(dirname(ablage), { recursive: true });
  writeFileSync(ablage, text);
  try {
    console.log(await erzeugeAuszug(wurzel, quelle.id, fassung.datei));
  } catch (error) {
    // Eine unzulässige Transkription (z. B. unbekannte Folie) bleibt nicht liegen.
    if (vorher === null) rmSync(ablage);
    else writeFileSync(ablage, vorher);
    throw error;
  }
  return 0;
}
