// Ersetzt-Anzeige (#344): `aufbereiten` setzt auf Seiten mit status deprecated und superseded_by
// einen abgeleiteten Hinweiskasten mit Link auf die Nachfolgerin (Regel nur in wiki/abloesung.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

function seite(felder: string, text = "## Überblick\n\nText."): string {
  return `---
type: fachbegriff
title: Begriff
description: Ein Begriff
sources: []
generated:
  by: test/0
  at: 2026-03-01T10:00:00Z
${felder}---

${text}

`;
}

const ALT = seite("status: deprecated\nsuperseded_by: /neu/b\n");
const NEU = seite("");

test("aufbereiten: ersetzte Seite trägt Hinweiskasten mit Link auf die Nachfolgerin, Rest unverändert", () => {
  const repo = neuesRepo({ "content/alt.md": ALT, "content/neu/b.md": NEU });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const text = lies(repo, "content/alt.md");
  assert.match(
    text,
    /\n---\n\n<!-- abgeleitet: ersetzt -->\n> \[!warning\] Ersetzt durch \[\/neu\/b\]\(\/neu\/b\)\n\n## Überblick\n/,
  );
  assert.equal(text.match(/Ersetzt durch/g)?.length, 1);
  assert.doesNotMatch(lies(repo, "content/neu/b.md"), /Ersetzt/);
});

test("Ersetzt-Anzeige: idempotent, pruefen leer, Hinweis verschwindet mit dem Status", () => {
  const repo = neuesRepo({ "content/alt.md": ALT, "content/neu/b.md": NEU });
  brainCli(repo, "aufbereiten");
  assert.deepEqual(brainCliJson(repo, "aufbereiten"), []);
  const p = brainCli(repo, "pruefen");
  assert.equal(p.code, 0, p.stdout);
  schreibe(repo, { "content/alt.md": lies(repo, "content/alt.md").replace("status: deprecated", "status: stable") });
  brainCli(repo, "aufbereiten");
  assert.doesNotMatch(lies(repo, "content/alt.md"), /Ersetzt durch|abgeleitet: ersetzt/);
});

test("Ersetzt-Anzeige: ohne Nachfolgerin oder bei totem Ziel kein Hinweiskasten", () => {
  const repo = neuesRepo({
    "content/a.md": seite("status: deprecated\n"),
    "content/b.md": seite("status: deprecated\nsuperseded_by: /gibt/es/nicht\n"),
  });
  brainCli(repo, "aufbereiten");
  assert.doesNotMatch(lies(repo, "content/a.md"), /Ersetzt durch/);
  assert.doesNotMatch(lies(repo, "content/b.md"), /Ersetzt durch/);
});
