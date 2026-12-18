// Command-Runner von Stryker (ADR 0011, Ticket #45): je Mutante die Tests der einen abweichenden Quelldatei.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { auswahlAusUmgebung, kommando, laufeMutante, testdateienFuer } from "../src/mutation/testlauf.ts";
import type { Zuordnung } from "../src/mutation/zuordnung.ts";

const z: Zuordnung = {
  bereiche: ["src/pruefen"],
  zuordnung: {
    "src/a.ts": ["test/a.test.ts", "test/gemeinsam.test.ts"],
    "src/b.ts": ["test/b.test.ts", "test/gemeinsam.test.ts"],
  },
  ausgeschlossen: {},
};

function ordner(dateien: Record<string, string>): string {
  const wurzel = mkdtempSync(join(tmpdir(), "mutation-testlauf-"));
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(wurzel, pfad)), { recursive: true });
    writeFileSync(join(wurzel, pfad), inhalt);
  }
  return wurzel;
}

test("Mutante in src/a.ts: nur die Tests von src/a.ts", () => {
  const original = ordner({ "src/a.ts": "a", "src/b.ts": "b" });
  const kopie = ordner({ "src/a.ts": "a mutiert", "src/b.ts": "b" });
  assert.deepEqual(testdateienFuer(z, kopie, original), ["test/a.test.ts", "test/gemeinsam.test.ts"]);
});

test("Mutante in src/b.ts: nur die Tests von src/b.ts", () => {
  const original = ordner({ "src/a.ts": "a", "src/b.ts": "b" });
  const kopie = ordner({ "src/a.ts": "a", "src/b.ts": "b mutiert" });
  assert.deepEqual(testdateienFuer(z, kopie, original), ["test/b.test.ts", "test/gemeinsam.test.ts"]);
});

test("Fehlt die Datei in der Kopie, gilt sie als mutiert", () => {
  const original = ordner({ "src/a.ts": "a", "src/b.ts": "b" });
  const kopie = ordner({ "src/b.ts": "b" });
  assert.deepEqual(testdateienFuer(z, kopie, original), ["test/a.test.ts", "test/gemeinsam.test.ts"]);
});

test("Ohne Abweichung (Trockenlauf): die Tests aller aufgenommenen Quellen, ohne Dubletten", () => {
  const original = ordner({ "src/a.ts": "a", "src/b.ts": "b" });
  const kopie = ordner({ "src/a.ts": "a", "src/b.ts": "b" });
  assert.deepEqual(testdateienFuer(z, kopie, original), ["test/a.test.ts", "test/gemeinsam.test.ts", "test/b.test.ts"]);
});

test("Trockenlauf mit Auswahl: nur die Tests der ausgewählten Quellen (Stryker mutiert nur diese)", () => {
  const original = ordner({ "src/a.ts": "a", "src/b.ts": "b" });
  const kopie = ordner({ "src/a.ts": "a", "src/b.ts": "b" });
  assert.deepEqual(testdateienFuer(z, kopie, original, ["src/b.ts"]), ["test/b.test.ts", "test/gemeinsam.test.ts"]);
});

test("laufeMutante: grüne Tests → 0, rote Tests → Exit ≠ 0 (nur die Tests der Mutante laufen)", () => {
  const original = ordner({
    "test-stryker-mapping.json": JSON.stringify({
      bereiche: [],
      zuordnung: { "src/a.ts": ["test/gut.test.ts"] },
      ausgeschlossen: {},
    }),
    "src/a.ts": "a",
    "test/gut.test.ts": 'import { test } from "node:test";\ntest("gut", () => {});\n',
  });
  const kopie = ordner({
    "src/a.ts": "a",
    "test/gut.test.ts": 'import { test } from "node:test";\ntest("gut", () => {});\n',
  });
  // Innerhalb von node --test setzt Node NODE_TEST_CONTEXT: ein verschachtelter Lauf meldet dann keine Fehler.
  const kontext = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try {
    assert.equal(laufeMutante(kopie, original, undefined, "pipe"), 0);
    writeFileSync(
      join(kopie, "test/gut.test.ts"),
      'import { test } from "node:test";\ntest("rot", () => { throw new Error("x"); });\n',
    );
    assert.notEqual(laufeMutante(kopie, original, undefined, "pipe"), 0);
  } finally {
    if (kontext !== undefined) process.env.NODE_TEST_CONTEXT = kontext;
  }
});

test("auswahlAusUmgebung: leer oder nicht gesetzt heißt alle aufgenommenen Quellen (undefined), sonst die Liste", () => {
  // Ticket #164: `[] || undefined` ergab nie undefined; eine leere Auswahl hätte node --test ohne Dateien gestartet.
  assert.equal(auswahlAusUmgebung(undefined), undefined);
  assert.equal(auswahlAusUmgebung(""), undefined);
  assert.equal(auswahlAusUmgebung(","), undefined);
  assert.deepEqual(auswahlAusUmgebung("src/a.ts,src/b.ts"), ["src/a.ts", "src/b.ts"]);
});

test("kommando: ohne Original Exit 2; mit Original läuft die Auswahl im Arbeitsordner llm-wiki/", () => {
  const meldung = console.error;
  console.error = () => {};
  try {
    assert.equal(kommando({}, "/gibt/es/nicht"), 2);
  } finally {
    console.error = meldung;
  }
  const original = ordner({
    "test-stryker-mapping.json": JSON.stringify({
      bereiche: [],
      zuordnung: { "src/a.ts": ["test/gut.test.ts"] },
      ausgeschlossen: {},
    }),
    "src/a.ts": "a",
    "test/gut.test.ts": 'import { test } from "node:test";\ntest("gut", () => {});\n',
  });
  const arbeitsordner = mkdtempSync(join(tmpdir(), "mutation-sandbox-"));
  const sandbox = join(arbeitsordner, "llm-wiki");
  mkdirSync(join(sandbox, "src"), { recursive: true });
  mkdirSync(join(sandbox, "test"), { recursive: true });
  writeFileSync(join(sandbox, "src/a.ts"), "a");
  writeFileSync(join(sandbox, "test/gut.test.ts"), 'import { test } from "node:test";\ntest("gut", () => {});\n');
  const kontext = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  try {
    assert.equal(kommando({ BRAIN_MUTATION_ORIGINAL: original, BRAIN_MUTATION_QUELLEN: "src/a.ts" }, arbeitsordner), 0);
  } finally {
    if (kontext !== undefined) process.env.NODE_TEST_CONTEXT = kontext;
  }
});

test("testlauf sollte als Programm ohne BRAIN_MUTATION_ORIGINAL mit Exit 2 und klarer Meldung abbrechen", () => {
  const umgebung = { ...process.env };
  delete umgebung.BRAIN_MUTATION_ORIGINAL;
  const skript = new URL("../src/mutation/testlauf.ts", import.meta.url).pathname;

  const r = spawnSync(process.execPath, [skript], { env: umgebung, encoding: "utf8" });

  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /BRAIN_MUTATION_ORIGINAL fehlt/);
});
