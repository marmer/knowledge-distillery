// Skill-Anleitungen (#378, ADR 0007): Ziel im Extraktionsauftrag; Selbstverbesserung über den Engine-Klon.
// Geprüft wird, was ./brain skill <name> ausgibt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixtureBrain } from "./fixture-brain.ts";
import { brainCli } from "./hilfen.ts";

const anleitung = (name: string): string => {
  const r = brainCli(fixtureBrain(), "skill", name);
  assert.equal(r.code, 0, r.stderr);
  return r.stdout;
};

test("brain-ingest: Extraktions-Agenten bekommen das Ziel ausdrücklich im Auftrag", () => {
  const text = anleitung("brain-ingest");
  assert.match(text, /Extraktions-Agenten[^\n]*Ziel[^\n]*(im|in ihrem) Auftrag/);
});

test("brain-ingest: neues Quellformat wird im Engine-Klon erschlossen, mit synthetischer Fixture, echte Quellen bleiben im Brain", () => {
  const text = anleitung("brain-ingest");
  assert.match(text, /Engine-Klon/);
  assert.match(text, /\.brain\/engine\.yaml/);
  assert.match(text, /synthetische Fixture/);
  assert.match(text, /verlassen das Brain-Repo nie/);
});

test("brain-retro: Verbesserungen laufen im Engine-Klon, Retro-Seiten bleiben im Brain-Repo", () => {
  const text = anleitung("brain-retro");
  assert.match(text, /Engine-Klon/);
  assert.match(text, /Merge Request/);
  assert.match(text, /synthetische Fixture/);
  assert.match(text, /Retro-Seiten? bleiben? im Brain-Repo/);
});
