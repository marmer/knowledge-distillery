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

test("stil sollte jeden Biome-Lint-Befund einzeln mit Fundstelle und Regel melden", () => {
  const wurzel = neuesRepo({ "beispiel/lint.ts": "export const a = 1;\n\ndebugger;\n\ndebugger;\n" });

  const r = brainCli(wurzel, "stil", "beispiel/lint.ts");

  assert.notEqual(r.code, 0);
  assert.match(r.stdout, /^beispiel\/lint\.ts:3:\d+ lint\/suspicious\/noDebugger: \S/m);
  assert.match(r.stdout, /^beispiel\/lint\.ts:5:\d+ lint\/suspicious\/noDebugger: \S/m);
  assert.match(r.stderr, /^2 Stilverstöße/m);
});

test("stil sollte bei einem Formatverstoß die erste unformatierte Zeile nennen, nicht Zeile 1", () => {
  const wurzel = neuesRepo({ "beispiel/spaet.py": "x = 1\n\n\ndef f( x ):\n    return x\n" });

  const r = brainCli(wurzel, "stil", "beispiel/spaet.py");

  assert.notEqual(r.code, 0);
  assert.match(r.stdout, /^beispiel\/spaet\.py:4 format: /m);
});

test("stil sollte Lint- und Formatverstoß derselben Python-Datei beide melden", () => {
  const wurzel = neuesRepo({ "beispiel/beide.py": SCHLECHT_PY });

  const r = brainCli(wurzel, "stil", "beispiel/beide.py");

  assert.notEqual(r.code, 0);
  assert.match(r.stdout, /^beispiel\/beide\.py:1:8: F401 /m);
  assert.match(r.stdout, /^beispiel\/beide\.py:4 format: /m);
  assert.match(r.stderr, /^2 Stilverstöße/m);
});

test("stil sollte Biome- und ruff-Befunde über mehrere Dateien in einer Zahl zusammenzählen", () => {
  const wurzel = neuesRepo({
    "beispiel/fmt.ts": "const   a = {x:1};\nexport { a };\n",
    "beispiel/zwei.py": "import os\nimport sys\n",
  });

  const r = brainCli(wurzel, "stil", "beispiel");

  assert.notEqual(r.code, 0);
  assert.match(r.stdout, /^beispiel\/fmt\.ts:1 format: /m);
  assert.match(r.stdout, /^beispiel\/zwei\.py:1:8: F401 /m);
  assert.match(r.stdout, /^beispiel\/zwei\.py:2:8: F401 /m);
  assert.match(r.stderr, /^3 Stilverstöße/m);
});

test("stil sollte einen Python-Syntaxfehler als Verstoß mit Fundstelle melden", () => {
  const wurzel = neuesRepo({ "beispiel/kaputt.py": "def f(:\n" });

  const r = brainCli(wurzel, "stil", "beispiel/kaputt.py");

  assert.notEqual(r.code, 0);
  assert.match(r.stdout, /^beispiel\/kaputt\.py:1:\d+: invalid-syntax: /m);
});

test("stil sollte bei einer unbekannten Option mit Exit 2 abbrechen und den Aufruf nennen", () => {
  const wurzel = neuesRepo();

  const r = brainCli(wurzel, "stil", "--foo");

  assert.equal(r.code, 2);
  assert.match(r.stdout + r.stderr, /Unbekannte Option: --foo\nAufruf: \.\/brain stil/);
});

test("stil --korrigieren sollte nicht behebbare Verstöße als solche ausweisen", () => {
  const wurzel = neuesRepo({ "beispiel/lint.ts": "debugger;\n" });

  const r = brainCli(wurzel, "stil", "--korrigieren", "beispiel");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /^1 Stilverstöße \(nicht automatisch behebbar\)\.$/m);
});

test("stil sollte einen ausdrücklich genannten Fachinhalt mit Hinweis überspringen, ohne Fehler", () => {
  const wurzel = neuesRepo({ "content/daten.json": '{"a":1,\n"b":2}\n' });

  const r = brainCli(wurzel, "stil", "content");

  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.match(r.stderr, /^Übersprungen \(Fachinhalt, nie Teil von \.\/brain stil\): content$/m);
});

test("stil sollte einen ausdrücklich genannten Dateityp ohne Prüfung als übersprungen melden", () => {
  const wurzel = neuesRepo({ "notiz.md": "#  Titel  \n" });

  const r = brainCli(wurzel, "stil", "notiz.md");

  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.match(r.stderr, /^Übersprungen \(kein TypeScript, JSON oder Python\): notiz\.md$/m);
});
