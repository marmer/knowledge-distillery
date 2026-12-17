// ./brain stil in-process: Werkzeugfehler von ruff (Doppelgänger im PATH) und Biome-Befunde außerhalb der gezählten
// Regeln. Eigene Datei, weil der PATH hier verändert wird; die Tests über den Launcher bleiben in stil.test.ts.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { neuesRepo } from "./hilfen.ts";

// Werkzeugfehler von ruff: der Lauf selbst scheitert, ohne einen Befund zu nennen. ruff ist auf dem Rechner nicht
// zwingend installiert; ein Doppelgänger im PATH zeigt das Verhalten, das der Test vorgibt. stil.ts übernimmt die
// Umgebung beim Laden (OHNE_FARBEN), deshalb wird der PATH vor dem Import gesetzt; das Verhalten liegt in einer
// Datei daneben, die jeder Test vor dem Aufruf neu schreibt.
const RUFF_ORDNER = mkdtempSync(join(tmpdir(), "brain-test-ruff-"));
writeFileSync(join(RUFF_ORDNER, "ruff"), '#!/bin/sh\nexec sh "$(dirname "$0")/verhalten" "$@"\n', { mode: 0o755 });
process.env.PATH = `${RUFF_ORDNER}:${process.env.PATH}`;
const { stil } = await import("../src/befehle/stil.ts");

/** Zusammenfassung von stil() bei Befunden oder Fehlern (stderr). */
const MELDUNG = "1 Stilverstöße; ./brain stil --korrigieren behebt, was möglich ist.";

function ruffVerhalten(skript: string): void {
  writeFileSync(join(RUFF_ORDNER, "verhalten"), `${skript}\n`);
}

function mitKonsole(lauf: () => void): { stdout: string[]; stderr: string[] } {
  const ausgabe = { stdout: [] as string[], stderr: [] as string[] };
  const log = console.log;
  const fehler = console.error;
  console.log = (...a: unknown[]) => ausgabe.stdout.push(a.join(" ").trimEnd());
  console.error = (...a: unknown[]) => ausgabe.stderr.push(a.join(" ").trimEnd());
  try {
    lauf();
  } finally {
    console.log = log;
    console.error = fehler;
  }
  return ausgabe;
}

test("stil: ruff bricht beim Lint ohne Befund ab → Exit 1 mit der Ausgabe des Werkzeugs", () => {
  const wurzel = neuesRepo({ "beispiel/test_c.py": "x = 1\n" });
  ruffVerhalten('echo "ruff: Konfiguration unlesbar" >&2; exit 2');
  const ausgabe = mitKonsole(() => {
    assert.equal(stil(wurzel, ["beispiel/test_c.py"]), 1);
  });
  assert.deepEqual(ausgabe.stderr, ["ruff: Konfiguration unlesbar", MELDUNG]);
  assert.deepEqual(ausgabe.stdout, []);
});

test("stil: ruff format bricht ohne Diff ab → Exit 1 mit der Ausgabe des Werkzeugs", () => {
  const wurzel = neuesRepo({ "beispiel/test_d.py": "x = 1\n" });
  ruffVerhalten('[ "$1" = check ] && exit 0; echo "ruff format: Abbruch" >&2; exit 2');
  const ausgabe = mitKonsole(() => {
    assert.equal(stil(wurzel, ["beispiel/test_d.py"]), 1);
  });
  assert.deepEqual(ausgabe.stderr, ["ruff format: Abbruch", MELDUNG]);
});

test("stil: ruff mit Lint-Befund und Exit ≠ 0 → der Befund zählt, die Werkzeugausgabe erscheint nicht", () => {
  const wurzel = neuesRepo({ "beispiel/test_e.py": "x = 1\n" });
  ruffVerhalten('[ "$1" = check ] && { echo "beispiel/test_e.py:1:1: F401 ungenutzt"; exit 1; }; exit 0');
  const ausgabe = mitKonsole(() => {
    assert.equal(stil(wurzel, ["beispiel/test_e.py"]), 1);
  });
  assert.deepEqual(ausgabe.stdout, ["beispiel/test_e.py:1:1: F401 ungenutzt"]);
  assert.deepEqual(ausgabe.stderr, [MELDUNG]);
});

test("stil: sauberes Python ohne Befund → Exit 0, keine Ausgabe", () => {
  const wurzel = neuesRepo({ "beispiel/test_f.py": "x = 1\n" });
  ruffVerhalten("exit 0");
  const ausgabe = mitKonsole(() => {
    assert.equal(stil(wurzel, ["beispiel/test_f.py"]), 0);
  });
  assert.deepEqual(ausgabe, { stdout: [], stderr: [] });
});

test("stil: Biome meldet einen Befund außerhalb der gezählten Regeln (unnötige Suppression) → Exit 1 mit Biome-Ausgabe", () => {
  const wurzel = neuesRepo({
    "beispiel/unnoetig.ts": "// biome-ignore lint/suspicious/noDebugger: nicht nötig\nexport const a = 1;\n",
  });
  const ausgabe = mitKonsole(() => {
    assert.equal(stil(wurzel, ["beispiel/unnoetig.ts"]), 1);
  });
  assert.ok(
    ausgabe.stderr.some((z) => z.includes("suppressions/unused")),
    ausgabe.stderr.join("\n"),
  );
  assert.equal(ausgabe.stderr.at(-1), MELDUNG);
});

test("stil: TypeScript ohne Befund bleibt ohne Ausgabe → Exit 0", () => {
  const wurzel = neuesRepo({ "beispiel/sauber.ts": "export const a = 1;\n" });
  const ausgabe = mitKonsole(() => {
    assert.equal(stil(wurzel, ["beispiel/sauber.ts"]), 0);
  });
  assert.deepEqual(ausgabe, { stdout: [], stderr: [] });
});
