// ./brain mutation (ADR 0011, Ticket #45): Auswahl der zu mutierenden Dateien aus den Argumenten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { auswahlAus } from "../src/befehle/mutation.ts";
import { Abbruch } from "../src/abbruch.ts";
import type { Zuordnung } from "../src/mutation/zuordnung.ts";

const z: Zuordnung = {
  bereiche: ["src/wiki/zeit.ts", "src/wiki/verfall.ts"],
  zuordnung: {
    "src/wiki/zeit.ts": ["test/zeitstempel.test.ts"],
    "src/wiki/verfall.ts": ["test/verfallsdatum.test.ts"],
  },
  ausgeschlossen: {},
};

test("--wochen: alle aufgenommenen Quellen, mit Wochenlauf-Markierung", () => {
  assert.deepEqual(auswahlAus(["--wochen"], z), {
    quellen: ["src/wiki/zeit.ts", "src/wiki/verfall.ts"],
    wochen: true,
    inkrementell: false,
  });
});

test("--inkrementell wird als Schalter erkannt, auch zusammen mit Dateien", () => {
  assert.deepEqual(auswahlAus(["src/wiki/zeit.ts", "--inkrementell"], z), {
    quellen: ["src/wiki/zeit.ts"],
    wochen: false,
    inkrementell: true,
  });
});

test("Dateien aus der Positivliste werden genommen", () => {
  assert.deepEqual(auswahlAus(["src/wiki/verfall.ts"], z).quellen, ["src/wiki/verfall.ts"]);
});

test("Datei außerhalb der Positivliste bricht ab", () => {
  assert.throws(
    () => auswahlAus(["src/wiki/anders.ts"], z),
    (e: unknown) => e instanceof Abbruch && /Positivliste/.test(e.message),
  );
});

test("Ohne Auswahl und mit --wochen plus Dateien bricht der Aufruf ab", () => {
  assert.throws(() => auswahlAus([], z), Abbruch);
  assert.throws(() => auswahlAus(["--wochen", "src/wiki/zeit.ts"], z), Abbruch);
});

test("--geaendert ohne Basis bricht ab", () => {
  assert.throws(() => auswahlAus(["--geaendert"], z), Abbruch);
});
