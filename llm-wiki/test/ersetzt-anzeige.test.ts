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

const FRONTMATTER = `---
type: fachbegriff
title: Begriff
description: Ein Begriff
sources: []
generated:
  by: test/0
  at: 2026-03-01T10:00:00Z
`;
const HINWEIS = "<!-- abgeleitet: ersetzt -->\n> [!warning] Ersetzt durch [/neu/b](/neu/b)";
const anzahl = (text: string) => text.match(/Ersetzt durch/g)?.length ?? 0;

test("Ersetzt-Anzeige: Hinweis direkt nach dem Frontmatter wird ersetzt, nicht verdoppelt", () => {
  const repo = neuesRepo({
    "content/alt.md": `${FRONTMATTER}status: deprecated\nsuperseded_by: /neu/b\n---\n${HINWEIS}\n\nText.\n`,
    "content/neu/b.md": NEU,
  });

  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  assert.equal(anzahl(lies(repo, "content/alt.md")), 1);
});

test("Ersetzt-Anzeige: wiederholtes aufbereiten lässt genau einen Hinweis stehen und ändert den Text nicht mehr", () => {
  const repo = neuesRepo({ "content/alt.md": ALT, "content/neu/b.md": NEU });
  brainCli(repo, "aufbereiten");
  const nachDem1 = lies(repo, "content/alt.md");

  brainCli(repo, "aufbereiten");
  brainCli(repo, "aufbereiten");

  assert.equal(anzahl(lies(repo, "content/alt.md")), 1);
  assert.equal(lies(repo, "content/alt.md"), nachDem1);
});

test("Ersetzt-Anzeige: ein Vorspann vor einem alten Hinweis-Marker geht nicht verloren", () => {
  const repo = neuesRepo({
    "content/alt.md": `${FRONTMATTER}status: deprecated\nsuperseded_by: /neu/b\n---\n\nVorspann.\n\n${HINWEIS}\n\nText.\n`,
    "content/neu/b.md": NEU,
  });

  brainCli(repo, "aufbereiten");

  assert.match(lies(repo, "content/alt.md"), /Vorspann\./);
});

test("Ersetzt-Anzeige: ein Hinweis am Dateiende bricht aufbereiten nicht ab und bleibt einmal stehen", () => {
  const repo = neuesRepo({
    "content/alt.md": `${FRONTMATTER}status: deprecated\nsuperseded_by: /neu/b\n---\n\n${HINWEIS}\n`,
    "content/neu/b.md": NEU,
  });

  const r = brainCli(repo, "aufbereiten");

  assert.equal(r.code, 0, r.stderr);
  assert.equal(anzahl(lies(repo, "content/alt.md")), 1);
});

test("Ersetzt-Anzeige: Text direkt nach dem Frontmatter bleibt erhalten, auch wenn der Hinweis davor steht", () => {
  const repo = neuesRepo({
    "content/alt.md": `${FRONTMATTER}status: deprecated\nsuperseded_by: /neu/b\n---\nText direkt.`,
    "content/neu/b.md": NEU,
  });

  brainCli(repo, "aufbereiten");

  assert.match(lies(repo, "content/alt.md"), /Ersetzt durch \[\/neu\/b\]\(\/neu\/b\)\n\nText direkt\./);
});

test("Ersetzt-Anzeige: Text direkt nach dem Frontmatter ohne Hinweis bekommt eine Leerzeile davor", () => {
  const repo = neuesRepo({
    "content/stabil.md": `${FRONTMATTER}status: stable\n---\nText direkt.\n`,
  });

  brainCli(repo, "aufbereiten");

  assert.match(lies(repo, "content/stabil.md"), /\n---\n\nText direkt\./);
});

test("Ersetzt-Anzeige: Frontmatter ohne Abschluss bleibt bei aufbereiten unverändert", () => {
  const offen = "---\ntitle: Offen\n\nText.\n";
  const repo = neuesRepo({ "content/offen.md": offen });

  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  assert.equal(lies(repo, "content/offen.md"), offen);
});

test("Ersetzt-Anzeige: eine Seite ohne Frontmatter mit Trennlinie bleibt bei aufbereiten unverändert", () => {
  const ohne = "Oben.\n\n---\nUnten.\n";
  const repo = neuesRepo({ "content/ohne.md": ohne });

  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  assert.equal(lies(repo, "content/ohne.md"), ohne);
});

test("Ersetzt-Anzeige: eine Retro-Seite ohne Ablösung läuft durch aufbereiten", () => {
  const repo = neuesRepo({
    "content/retro/r.md": `---
type: retro
title: Retro
description: Eine Retro
sources: []
generated:
  by: test/0
  at: 2026-03-01T10:00:00Z
---

Rückblick.
`,
  });

  const r = brainCli(repo, "aufbereiten");

  assert.equal(r.code, 0, r.stderr);
});
