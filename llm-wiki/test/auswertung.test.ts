// Gemeinsame Auswertung von ./brain pruefen und ./brain hinweise (wiki/auswertung.ts): Funde synchroner und
// asynchroner Auswertungen, Seitenauswahl, Abbruch bei unbekannter Option und bei --geaendert mit Seitenangabe.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { Abbruch } from "../src/abbruch.ts";
import { type Auswertung, werteAus } from "../src/wiki/auswertung.ts";
import { neuesRepo } from "./hilfen.ts";

const befund = (datei: string, meldung: string) => ({ regel: "test", datei, meldung });

/** Die Ausgabe der Funde (console.log) lenken, damit der Testlauf lesbar bleibt. */
async function ohneAusgabe<T>(lauf: () => Promise<T>): Promise<T> {
  const log = mock.method(console, "log", () => {});
  try {
    return await lauf();
  } finally {
    log.mock.restore();
  }
}

test("werteAus sollte die Funde synchroner und asynchroner Auswertungen in Reihenfolge sammeln", async () => {
  const wurzel = neuesRepo({ "content/a.md": "Text.\n" });
  const synchron: Auswertung = () => [befund("content/a.md", "eins")];
  const asynchron: Auswertung = async () => [befund("content/a.md", "zwei")];

  const funde = await ohneAusgabe(() => werteAus(wurzel, [], [synchron, asynchron]));

  assert.deepEqual(
    funde.map((f) => f.meldung),
    ["eins", "zwei"],
  );
});

test("werteAus sollte den Fehler einer Auswertung als Ablehnung weitergeben", async () => {
  const wurzel = neuesRepo({ "content/a.md": "Text.\n" });
  const kaputt: Auswertung = () => {
    throw new Error("kaputt");
  };

  await assert.rejects(
    ohneAusgabe(() => werteAus(wurzel, [], [kaputt])),
    /kaputt/,
  );
});

test("werteAus sollte bei Seitenangaben nur deren Funde melden, auch mit führendem ./", async () => {
  const wurzel = neuesRepo({ "content/a.md": "Text.\n", "content/b.md": "Text.\n" });
  const auswertung: Auswertung = () => [befund("content/a.md", "a"), befund("content/b.md", "b")];

  const funde = await ohneAusgabe(() => werteAus(wurzel, ["./content/a.md"], [auswertung]));

  assert.deepEqual(
    funde.map((f) => f.datei),
    ["content/a.md"],
  );
});

test("werteAus sollte bei einer unbekannten Option abbrechen", async () => {
  const wurzel = neuesRepo({ "content/a.md": "Text.\n" });

  await assert.rejects(
    ohneAusgabe(() => werteAus(wurzel, ["--nix"], [])),
    (fehler) => fehler instanceof Abbruch && /Unbekannte Option: --nix/.test(fehler.message),
  );
});

test("werteAus sollte --geaendert zusammen mit Seitenangaben ablehnen", async () => {
  const wurzel = neuesRepo({ "content/a.md": "Text.\n" });

  await assert.rejects(
    ohneAusgabe(() => werteAus(wurzel, ["--geaendert", "content/a.md"], [])),
    (fehler) => fehler instanceof Abbruch && /lässt sich nicht mit Seitenangaben verbinden/.test(fehler.message),
  );
});

test("werteAus sollte --geaendert ohne Git-Repository abbrechen", async () => {
  const wurzel = neuesRepo({ "content/a.md": "Text.\n" });

  await assert.rejects(
    ohneAusgabe(() => werteAus(wurzel, ["--geaendert"], [])),
    (fehler) => fehler instanceof Abbruch && /braucht ein Git-Repository/.test(fehler.message),
  );
});
