// Einstieg des CLI (src/cli.ts): --help nach dem Befehl zeigt einen Hinweis, unbekannte Befehle brechen mit Exit 2 ab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { brainCli, neuesRepo } from "./hilfen.ts";

test("ein Befehl mit --help als erstem Argument zeigt den Aufruf-Hinweis und führt den Befehl nicht aus", () => {
  const repo = neuesRepo();

  const r = brainCli(repo, "schema", "--help");

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Aufruf: \.\/brain schema/);
  assert.doesNotMatch(r.stdout, /Schema|^---/m);
});

test("ein Befehl mit -h als erstem Argument zeigt ebenfalls den Hinweis", () => {
  const r = brainCli(neuesRepo(), "pruefen", "-h");

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Aufruf: \.\/brain pruefen/);
});

test("ein unbekannter Befehl → Exit 2 mit Verweis auf die Hilfe", () => {
  const r = brainCli(neuesRepo(), "gibt-es-nicht");

  assert.equal(r.code, 2);
  assert.match(r.stderr, /Unbekannter Befehl: gibt-es-nicht\. Hilfe: \.\/brain --help/);
});
