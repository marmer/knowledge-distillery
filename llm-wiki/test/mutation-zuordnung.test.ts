// Zwangs-Test für Mutation Testing (Ticket #45, ADR 0011): jede .ts-Quelldatei in den Positivlisten-Bereichen
// ist entschieden, aufgenommen mit Testzuordnung oder ausgeschlossen mit Begründung. Sonst wird der Test rot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { bereichsdateien, pruefeZuordnung, type Zuordnung } from "../src/mutation/zuordnung.ts";

const UNTERBAU = fileURLToPath(new URL("..", import.meta.url));

/** Alle Dateien unter den Bereichen (Ordner rekursiv, Dateien als sie selbst), relativ zum Unterbau. */
function dateienIn(bereiche: string[]): string[] {
  return bereiche.flatMap((bereich) => {
    const voll = join(UNTERBAU, bereich);
    if (!existsSync(voll)) return [];
    if (!statSync(voll).isDirectory()) return [bereich];
    return readdirSync(voll, { recursive: true }).map((p) => `${bereich}/${String(p).split("\\").join("/")}`);
  });
}

const basis: Zuordnung = {
  bereiche: ["src/pruefen", "src/wiki/verfall.ts"],
  zuordnung: { "src/pruefen/regeln/a.ts": ["test/a.test.ts"] },
  ausgeschlossen: {
    "src/pruefen/regel.ts": "nur Typen, keine Logik",
    "src/wiki/verfall.ts": "Fixture: bewusst ausgeschlossen",
  },
};
const quellen = ["src/pruefen/regeln/a.ts", "src/pruefen/regel.ts", "src/wiki/verfall.ts"];
const vorhanden = new Set(["src/pruefen/regeln/a.ts", "src/pruefen/regel.ts", "src/wiki/verfall.ts", "test/a.test.ts"]);
const existiert = (pfad: string): boolean => vorhanden.has(pfad);

test("bereichsdateien: Ordner rekursiv und einzelne Dateien, nur .ts", () => {
  const alle = [
    "src/pruefen/regel.ts",
    "src/pruefen/regeln/a.ts",
    "src/pruefen/regeln/a.json",
    "src/pruefen-neu/b.ts",
    "src/wiki/verfall.ts",
    "src/wiki/zeit.ts",
  ];
  assert.deepEqual(bereichsdateien(["src/pruefen", "src/wiki/verfall.ts"], alle), [
    "src/pruefen/regel.ts",
    "src/pruefen/regeln/a.ts",
    "src/wiki/verfall.ts",
  ]);
});

test("Positiver Fall: jede Quelle entschieden, Testdateien vorhanden → keine Befunde", () => {
  assert.deepEqual(pruefeZuordnung(basis, quellen, existiert), []);
});

test("Negativfall: Quelldatei im Bereich ohne Entscheidung → Befund", () => {
  const befunde = pruefeZuordnung(basis, [...quellen, "src/pruefen/regeln/neu.ts"], existiert);
  assert.deepEqual(befunde, ["nicht entschieden: src/pruefen/regeln/neu.ts (weder aufgenommen noch ausgeschlossen)"]);
});

test("Negativfall: Quelldatei zugleich aufgenommen und ausgeschlossen → Befund", () => {
  const z: Zuordnung = { ...basis, ausgeschlossen: { ...basis.ausgeschlossen, "src/pruefen/regeln/a.ts": "Grund" } };
  assert.deepEqual(pruefeZuordnung(z, quellen, existiert), [
    "doppelt entschieden: src/pruefen/regeln/a.ts (aufgenommen und ausgeschlossen)",
  ]);
});

test("Negativfall: Ausschluss ohne Begründung → Befund", () => {
  const z: Zuordnung = { ...basis, ausgeschlossen: { ...basis.ausgeschlossen, "src/pruefen/regel.ts": "  " } };
  assert.deepEqual(pruefeZuordnung(z, quellen, existiert), ["Ausschluss ohne Begründung: src/pruefen/regel.ts"]);
});

test("Negativfall: Testdatei fehlt oder Testliste leer → Befund", () => {
  const fehlt: Zuordnung = { ...basis, zuordnung: { "src/pruefen/regeln/a.ts": ["test/weg.test.ts"] } };
  assert.deepEqual(pruefeZuordnung(fehlt, quellen, existiert), [
    "Testdatei fehlt: test/weg.test.ts (Zuordnung von src/pruefen/regeln/a.ts)",
  ]);
  const leer: Zuordnung = { ...basis, zuordnung: { "src/pruefen/regeln/a.ts": [] } };
  assert.deepEqual(pruefeZuordnung(leer, quellen, existiert), ["keine Testdatei für src/pruefen/regeln/a.ts"]);
});

test("Negativfall: Eintrag für Datei außerhalb der Bereiche oder nicht vorhanden → Befund", () => {
  const z: Zuordnung = { ...basis, zuordnung: { ...basis.zuordnung, "src/anderswo.ts": ["test/a.test.ts"] } };
  assert.deepEqual(pruefeZuordnung(z, quellen, existiert), [
    "Zuordnung zu Datei außerhalb der Bereiche oder nicht vorhanden: src/anderswo.ts",
  ]);
});

test("Der Zwangs-Test auf dem Repo: jede Datei der Positivlisten-Bereiche ist entschieden", () => {
  const mapping = JSON.parse(readFileSync(join(UNTERBAU, "test-stryker-mapping.json"), "utf8")) as Zuordnung;
  const quellen = bereichsdateien(mapping.bereiche, dateienIn(mapping.bereiche));
  assert.ok(quellen.length > 0, "keine Quelldateien in den Bereichen gefunden");
  const existiertImRepo = (pfad: string): boolean => existsSync(join(UNTERBAU, pfad));
  assert.deepEqual(pruefeZuordnung(mapping, quellen, existiertImRepo), []);
});
