// `--help`/`-h` nach einem Befehl zeigt die Hilfe, statt den Befehl damit auszuführen.
// Hintergrund (Retro 2026-12-10): `./brain protokoll --help` hatte einen Junk-Eintrag „--help“ angelegt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { neuesRepo, brainCli } from "./hilfen.ts";

test("./brain protokoll --help → Hilfe statt Junk-Eintrag", () => {
  const repo = neuesRepo();

  const r = brainCli(repo, "protokoll", "--help");

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /--help/);
  assert.equal(existsSync(join(repo, "protokoll")), false, "Es wurde kein Protokolleintrag angelegt");
});

test("./brain protokoll -h → ebenfalls Hilfe, kein Eintrag", () => {
  const repo = neuesRepo();

  const r = brainCli(repo, "protokoll", "-h");

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /--help/);
  assert.equal(existsSync(join(repo, "protokoll")), false);
});

test("./brain protokoll ohne Text → Aufruf-Hinweis, kein Eintrag (unverändert)", () => {
  const repo = neuesRepo();

  const r = brainCli(repo, "protokoll");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Aufruf/);
  assert.equal(existsSync(join(repo, "protokoll")), false);
});
