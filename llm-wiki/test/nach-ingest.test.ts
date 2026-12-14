// Neuausrichtung nach einer Zieländerung, soweit mechanisch: Der Ziel-Stand steigt, ./brain hinweise
// meldet alle Quellenseiten als ziel-stand-veraltet; der Nach-Ingest setzt den Vermerk je Quelle hoch,
// bis keine Hinweise mehr übrig sind. Ein Vermerk über dem Stand der Ziel-Seite ist ein Fehler
// (./brain pruefen, Regel ziel-stand-vermerk), weil er eine spätere Zieländerung verdecken würde.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, schreibe, brainCli } from "./hilfen.ts";

type Fund = { regel: string; datei: string; meldung: string };

function seite(type: string, stand: number | string | undefined, koerper: string): string {
  const vermerk = stand === undefined ? "" : `x-brain-ziel-stand: ${stand}\n`;
  return `---
type: ${type}
title: Seite ${type}
description: Eine Seite
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
${vermerk}---

${koerper}`;
}

const ziel = (stand: number) => ({ "content/ziel.md": seite("ziel", stand, "Ziel.\n") });
const quelle = (name: string, stand: number | string | undefined) => ({
  [`content/quellen/${name}.md`]: seite("quelle", stand, "## Verwendet in\n\n- [K](/komponenten/k.md)\n"),
});
const fachseite = {
  "content/komponenten/k.md": seite("komponente", undefined, "Aus [A](/quellen/a.md) und [B](/quellen/b.md).\n"),
};

function funde(repo: string, befehl: "pruefen" | "hinweise", regel: string): string[] {
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const r = brainCli(repo, befehl);
  return (JSON.parse(r.stdout) as Fund[]).filter((f) => f.regel === regel).map((f) => f.datei);
}

test("Nach-Ingest: Ziel-Stand erhöht → alle Quellen gemeldet; Vermerk je Quelle hochgesetzt → Hinweise leer", () => {
  const repo = neuesRepo({ ...ziel(1), ...quelle("a", 1), ...quelle("b", 1), ...fachseite });
  assert.deepEqual(funde(repo, "hinweise", "ziel-stand-veraltet"), []);

  schreibe(repo, ziel(2));
  assert.deepEqual(funde(repo, "hinweise", "ziel-stand-veraltet"), ["content/quellen/a.md", "content/quellen/b.md"]);

  schreibe(repo, quelle("a", 2));
  assert.deepEqual(funde(repo, "hinweise", "ziel-stand-veraltet"), ["content/quellen/b.md"]);

  schreibe(repo, quelle("b", 2));
  assert.deepEqual(funde(repo, "hinweise", "ziel-stand-veraltet"), []);
  assert.deepEqual(funde(repo, "pruefen", "ziel-stand-vermerk"), []);
});

test("Vermerk über dem Ziel-Stand oder ungültig → Befund ziel-stand-vermerk; ohne gültigen Ziel-Stand nur der Hinweis", () => {
  const repo = neuesRepo({ ...ziel(2), ...quelle("a", 3), ...quelle("b", "zwei"), ...fachseite });
  assert.deepEqual(funde(repo, "pruefen", "ziel-stand-vermerk"), ["content/quellen/a.md", "content/quellen/b.md"]);
  const r = brainCli(repo, "pruefen", "content/quellen/a.md");
  assert.equal(r.code, 1);
  assert.match(r.stdout, /3.*2/);

  schreibe(repo, { "content/ziel.md": seite("ziel", undefined, "Ziel.\n") });
  assert.deepEqual(funde(repo, "pruefen", "ziel-stand-vermerk"), ["content/quellen/b.md"]);
});
