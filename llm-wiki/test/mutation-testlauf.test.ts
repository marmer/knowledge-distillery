// Command-Runner von Stryker (ADR 0011, Ticket #45): je Mutante die Tests der einen abweichenden Quelldatei.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { testdateienFuer } from "../src/mutation/testlauf.ts";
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
