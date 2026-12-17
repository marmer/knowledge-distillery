// Das Schema beschreibt jeden Status, den ./brain melden kann, und nennt nur Befehle, die es gibt.
// Einzige Nahtstelle ist ./brain: Die Hilfe (./brain --help) ist die Quelle für Befehle und Status,
// das Schema (SCHEMA.md) wird dagegen abgeglichen. Die Status selbst prüfen fassungen/vergleich-Tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { neuesRepo, brainCli } from "./hilfen.ts";

const schema = readFileSync(fileURLToPath(new URL("../SCHEMA.md", import.meta.url)), "utf8");
const hilfe = brainCli(neuesRepo(), "--help").stdout;

/** Status, die fassungen (Quelle) und vergleich (Stelle, Beleg) melden; die Hilfe nennt jeden davon. */
const STATUS = [
  "neu",
  "geändert",
  "unverändert",
  "doppelt",
  "unlesbar",
  "zugeordnet",
  "kopie-abweichend",
  "umsortiert",
  "verschoben",
  "hinzugefügt",
  "entfernt",
];

test("die Hilfe nennt jeden Status von fassungen und vergleich, und das Schema beschreibt ihn", () => {
  assert.match(hilfe, /^Aufruf: \.\/brain /);
  for (const status of STATUS) {
    assert.ok(hilfe.includes(status), `Status ${status} fehlt in ./brain --help`);
    assert.ok(schema.includes(`\`${status}\``), `Status ${status} fehlt im Schema`);
  }
});

test("Schema nennt nur ./brain-Befehle, die die Hilfe kennt", () => {
  const befehle = new Set([...schema.matchAll(/\.\/brain ([a-zäöü]+)\b/g)].map((m) => m[1]));
  assert.ok(befehle.size > 0);
  for (const befehl of befehle)
    assert.match(hilfe, new RegExp(`^  ${befehl}\\b`, "m"), `./brain ${befehl} gibt es nicht`);
});

test("schema gibt das Schema unverändert aus; Argumente werden abgelehnt", () => {
  const repo = neuesRepo();

  const ausgabe = brainCli(repo, "schema");
  const mitArgument = brainCli(repo, "schema", "extra");

  assert.equal(ausgabe.code, 0, ausgabe.stderr);
  assert.equal(ausgabe.stdout, schema);
  assert.notEqual(mitArgument.code, 0);
  assert.match(mitArgument.stderr, /Aufruf: \.\/brain schema/);
});
