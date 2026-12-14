// Feldnamen zentral (#365, #373, ADR 0007): alle Frontmatter-Feldnamen kommen aus llm-wiki/src/felder.ts,
// eingestellt auf das Format des geöffneten Brains. Format 1 trägt das Präfix x-wiki-, Format 2 x-brain-.
// Namen älterer Formate kennen außer felder.ts (Lesen im Fenster) nur die Migrationsschritte (src/migration).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { feldnamen, felder, stelleFelderEin } from "../src/felder.ts";

const SRC = join(import.meta.dirname, "..", "src");
const quelltexte = (ordner: string): string[] =>
  readdirSync(ordner).flatMap((n) => {
    const pfad = join(ordner, n);
    return statSync(pfad).isDirectory() ? quelltexte(pfad) : /\.(ts|md)$/.test(n) ? [pfad] : [];
  });
const ausserhalb = (erlaubt: RegExp, text: string): string[] =>
  quelltexte(SRC)
    .filter((d) => !erlaubt.test(d))
    .filter((d) => readFileSync(d, "utf8").includes(text));

test("Format 1: die bisherigen Feldnamen mit Präfix x-wiki-", () => {
  assert.deepEqual(feldnamen(1), {
    stelle: "x-wiki-stelle",
    kapitel: "x-wiki-kapitel",
    deckung: "x-wiki-deckung",
    zielStand: "x-wiki-ziel-stand",
    indexGrenze: "x-wiki-index-grenze",
    excelZeilen: "x-wiki-excel-zeilen",
    indexTeil: "x-wiki-index-teil",
  });
});

test("Format 2: dieselben Felder mit Präfix x-brain-", () => {
  assert.deepEqual(feldnamen(2), {
    stelle: "x-brain-stelle",
    kapitel: "x-brain-kapitel",
    deckung: "x-brain-deckung",
    zielStand: "x-brain-ziel-stand",
    indexGrenze: "x-brain-index-grenze",
    excelZeilen: "x-brain-excel-zeilen",
    indexTeil: "x-brain-index-teil",
  });
});

test("unbekanntes Format → Fehler statt stiller Annahme", () => {
  assert.throws(() => feldnamen(99), /Format 99/);
});

test("stelleFelderEin stellt die Feldnamen des Brain-Formats ein", () => {
  stelleFelderEin(1);
  assert.equal(felder.zielStand, "x-wiki-ziel-stand");
  stelleFelderEin(2);
  assert.equal(felder.zielStand, "x-brain-ziel-stand");
});

test("alte Feldnamen im Quelltext nur in felder.ts und im Migrationsschritt", () => {
  assert.deepEqual(ausserhalb(/(felder\.ts|[\\/]migration[\\/].*)$/, "x-wiki-"), []);
});

test("aktuelle Feldnamen im Quelltext nur in felder.ts und im Migrationsschritt", () => {
  assert.deepEqual(ausserhalb(/(felder\.ts|[\\/]migration[\\/].*)$/, "x-brain-"), []);
});
