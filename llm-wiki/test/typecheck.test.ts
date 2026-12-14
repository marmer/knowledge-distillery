// ./brain typecheck: prüft TypeScript ohne Ausgabe (Spec #290, Nachtrag 4).
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { neuesRepo, brainCli } from "./hilfen.ts";

test("typecheck: Typfehler im Beispiel → Exit ≠ 0 mit Datei und Zeile", () => {
  const wurzel = neuesRepo({
    "beispiel/kaputt.ts": 'const zahl: number = "kein Zahl";\nexport default zahl;\n',
  });
  const r = brainCli(wurzel, "typecheck", "beispiel");
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /kaputt\.ts\(1,\d+\).*TS2322/);
});

test("typecheck: fehlerfreies Beispiel (auch mit node:-Modulen) → Exit 0, keine Ausgabedateien", () => {
  const wurzel = neuesRepo({
    "beispiel/package.json": '{"type":"module"}',
    "beispiel/gut.ts": 'import { basename } from "node:path";\nexport const name: string = basename("/a/b.txt");\n',
  });
  const r = brainCli(wurzel, "typecheck", "beispiel");
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.deepEqual(readdirSync(join(wurzel, "beispiel")), ["gut.ts", "package.json"]);
});

test("typecheck: nicht verwendbare Typ-Syntax (Enum) wird gemeldet, weil Node sie nicht entfernt", () => {
  const wurzel = neuesRepo({ "beispiel/enum.ts": "export enum Farbe { Rot }\n" });
  const r = brainCli(wurzel, "typecheck", "beispiel");
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /enum\.ts\(1,/);
});

test("typecheck: unbekannter Pfad → Exit 2", () => {
  const r = brainCli(neuesRepo(), "typecheck", "gibt-es-nicht");
  assert.equal(r.code, 2);
});

test("typecheck ohne Pfad prüft den Unterbau selbst und ist fehlerfrei", () => {
  const r = brainCli(neuesRepo(), "typecheck");
  assert.equal(r.code, 0, r.stdout + r.stderr);
});
