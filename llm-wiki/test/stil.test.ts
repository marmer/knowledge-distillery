// ./brain stil: Lint und Formatierung (Biome für TypeScript/JSON, ruff für Python), Spec #290, Nachtrag 5.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lies, neuesRepo, brainCli } from "./hilfen.ts";

const SCHLECHT_TS = "const   a = {x:1,\n y:2};\nexport {a};\n";
const GUT_TS = "const a = { x: 1, y: 2 };\nexport { a };\n";

test("stil: unformatierte TypeScript-Datei → Exit ≠ 0 mit Datei und Zeile, Datei bleibt unverändert", () => {
  const wurzel = neuesRepo({ "beispiel/schlecht.ts": SCHLECHT_TS });
  const r = brainCli(wurzel, "stil", "beispiel");
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /beispiel\/schlecht\.ts:\d+/);
  assert.equal(lies(wurzel, "beispiel/schlecht.ts"), SCHLECHT_TS);
});

test("stil: Lint-Verstoß in TypeScript → Exit ≠ 0 mit Datei, Zeile und Regel", () => {
  const wurzel = neuesRepo({ "beispiel/lint.ts": "export const a = 1;\n\ndebugger;\n" });
  const r = brainCli(wurzel, "stil", "beispiel/lint.ts");
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /beispiel\/lint\.ts:3:\d+ lint\/suspicious\/noDebugger/);
});

test("stil --korrigieren: behebt die Formatierung, danach besteht die Prüfung", () => {
  const wurzel = neuesRepo({ "beispiel/schlecht.ts": SCHLECHT_TS });
  const korrigiert = brainCli(wurzel, "stil", "beispiel", "--korrigieren");
  assert.equal(korrigiert.code, 0, korrigiert.stdout + korrigiert.stderr);
  assert.equal(lies(wurzel, "beispiel/schlecht.ts"), GUT_TS);
  assert.equal(brainCli(wurzel, "stil", "beispiel").code, 0);
});

test("stil --korrigieren: nicht automatisch behebbare Verstöße bleiben ein Fehler", () => {
  const wurzel = neuesRepo({ "beispiel/lint.ts": "debugger;\n" });
  const r = brainCli(wurzel, "stil", "--korrigieren", "beispiel");
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /beispiel\/lint\.ts:1:\d+ lint\/suspicious\/noDebugger/);
});

test("stil: JSON wird mitgeprüft und korrigiert", () => {
  const wurzel = neuesRepo({ "beispiel/daten.json": '{"a":1,\n"b":[1,2]}\n' });
  const r = brainCli(wurzel, "stil", "beispiel/daten.json");
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /beispiel\/daten\.json:\d+/);
  assert.equal(brainCli(wurzel, "stil", "--korrigieren", "beispiel/daten.json").code, 0);
  assert.equal(lies(wurzel, "beispiel/daten.json"), '{ "a": 1, "b": [1, 2] }\n');
});

const SCHLECHT_PY = "import os\n\n\ndef f( x ):\n    return  x\n";

test("stil: ruff meldet Lint-Verstoß in Python mit Datei und Zeile", () => {
  const wurzel = neuesRepo({ "beispiel/test_a.py": SCHLECHT_PY });
  const r = brainCli(wurzel, "stil", "beispiel");
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /beispiel\/test_a\.py:1:\d+.*F401/);
  assert.equal(lies(wurzel, "beispiel/test_a.py"), SCHLECHT_PY);
});

test("stil: ruff meldet unformatierte Python-Datei mit Fundstelle", () => {
  const wurzel = neuesRepo({ "beispiel/test_b.py": "def f( x ):\n    return  x\n" });
  const r = brainCli(wurzel, "stil", "beispiel/test_b.py");
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /beispiel\/test_b\.py:1\b.*format/);
});

test("stil --korrigieren: ruff behebt Lint und Format, danach grün", () => {
  const wurzel = neuesRepo({ "beispiel/test_a.py": SCHLECHT_PY });
  const r = brainCli(wurzel, "stil", "--korrigieren", "beispiel");
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(lies(wurzel, "beispiel/test_a.py"), "def f(x):\n    return x\n");
  assert.equal(brainCli(wurzel, "stil", "beispiel").code, 0);
});

test("stil: installierte Fremd-Skills (.agents/skills, .claude/skills) werden nie geprüft oder verändert", () => {
  const unformatiert = '{"a":1,\n"b":2}\n';
  const wurzel = neuesRepo({
    ".agents/skills/fremd/daten.json": unformatiert,
    ".claude/skills/fremd/daten.json": unformatiert,
  });
  for (const pfad of [".agents/skills", ".claude/skills/fremd/daten.json", "."]) {
    for (const zusatz of [[], ["--korrigieren"]]) {
      const r = brainCli(wurzel, "stil", pfad, ...zusatz);
      assert.equal(r.code, 0, `${pfad} ${zusatz}: ${r.stdout}${r.stderr}`);
    }
  }
  assert.equal(lies(wurzel, ".agents/skills/fremd/daten.json"), unformatiert);
  assert.equal(lies(wurzel, ".claude/skills/fremd/daten.json"), unformatiert);
});

test("stil: Fachinhalte (content/, raw/) werden nie geprüft oder verändert", () => {
  const unformatiert = '{"a":1,\n"b":2}\n';
  const wurzel = neuesRepo({ "raw/quellenregister.json": unformatiert, "content/daten.json": unformatiert });
  for (const pfad of ["raw", "content/daten.json", "."]) {
    for (const zusatz of [[], ["--korrigieren"]]) {
      const r = brainCli(wurzel, "stil", pfad, ...zusatz);
      assert.equal(r.code, 0, `${pfad} ${zusatz}: ${r.stdout}${r.stderr}`);
    }
  }
  assert.equal(lies(wurzel, "raw/quellenregister.json"), unformatiert);
  assert.equal(lies(wurzel, "content/daten.json"), unformatiert);
});

test("stil: Ordner werden rekursiv durchsucht, node_modules ausgelassen", () => {
  const wurzel = neuesRepo({
    "a/b/tief.ts": SCHLECHT_TS,
    "a/node_modules/x/lib.ts": SCHLECHT_TS,
  });
  const r = brainCli(wurzel, "stil", "a");
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /a\/b\/tief\.ts:\d+/);
  assert.doesNotMatch(r.stdout + r.stderr, /node_modules/);
});

test("stil ohne Pfad prüft den Unterbau und die Python-Tests selbst und ist fehlerfrei", () => {
  const r = brainCli(neuesRepo(), "stil");
  assert.equal(r.code, 0, r.stdout + r.stderr);
});

test("stil: andere Dateitypen werden übersprungen, unbekannter Pfad → Exit 2", () => {
  const wurzel = neuesRepo({ "notiz.md": "#  Titel  \n" });
  assert.equal(brainCli(wurzel, "stil", "notiz.md").code, 0);
  assert.equal(brainCli(wurzel, "stil", "gibt-es-nicht").code, 2);
});
