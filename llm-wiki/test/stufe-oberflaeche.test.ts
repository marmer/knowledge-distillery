// Vertrauensstufe und OKF-Version in der Oberfläche (#341): `aufbereiten` schreibt die Stufe als
// abgeleitetes Feld `vertrauensstufe` (Regel nur in vertrauen.ts) und erhält okf_version im Kopf der Wurzel-index.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

function seite(title: string, verified = ""): string {
  return `---
type: komponente
title: ${title}
description: Probe
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
${verified}---

Text.
`;
}

function kopf(text: string): Record<string, unknown> {
  return parse(text.split("---\n")[1]) as Record<string, unknown>;
}

const MASCHINELL = "verified:\n  - by: process:lauf\n    at: 2026-02-01T00:00:00Z\n";
const MENSCH = "verified:\n  - by: human:mm\n    at: 2026-02-01T00:00:00Z\n";

test("aufbereiten schreibt die Vertrauensstufe lesbar auf Deutsch als abgeleitetes Feld", () => {
  const repo = neuesRepo({
    "content/k/a.md": seite("A"),
    "content/k/b.md": seite("B", MASCHINELL),
    "content/k/c.md": seite("C", MENSCH),
  });
  const r = brainCli(repo, "aufbereiten");
  assert.equal(r.code, 0, r.stderr);
  assert.equal(kopf(lies(repo, "content/k/a.md")).vertrauensstufe, "ungeprüft");
  assert.equal(kopf(lies(repo, "content/k/b.md")).vertrauensstufe, "maschinell bestätigt");
  assert.equal(kopf(lies(repo, "content/k/c.md")).vertrauensstufe, "von Menschen geprüft");
  // Rest der Seite unverändert, Feld nur einmal
  assert.match(lies(repo, "content/k/a.md"), /^generated:\n {2}by: test\/0\n {2}at: 2026-01-01T00:00:00Z\n/m);
  assert.equal(lies(repo, "content/k/a.md").match(/vertrauensstufe:/g)?.length, 1);
  // Index und Prüfkorb tragen es nicht
  assert.equal(kopf(lies(repo, "content/k/index.md")).vertrauensstufe, undefined);
  assert.equal(kopf(lies(repo, "content/pruefkorb.md")).vertrauensstufe, undefined);
});

test("Vertrauensstufe: zweiter Lauf ändert nichts, Änderung der Prüfung wird nachgezogen, pruefen bleibt leer", () => {
  const repo = neuesRepo({ "content/k/a.md": seite("A") });
  brainCli(repo, "aufbereiten");
  assert.deepEqual(brainCliJson(repo, "aufbereiten"), []);
  schreibe(repo, { "content/k/a.md": seite("A", MENSCH) });
  const geaendert = brainCliJson<string[]>(repo, "aufbereiten");
  assert.ok(geaendert.includes("content/k/a.md"));
  assert.equal(kopf(lies(repo, "content/k/a.md")).vertrauensstufe, "von Menschen geprüft");
  const p = brainCli(repo, "pruefen");
  assert.equal(p.code, 0, p.stdout);
});

test("ein von Hand gesetztes Feld vertrauensstufe wird überschrieben; Seiten ohne Frontmatter bleiben unberührt", () => {
  const repo = neuesRepo({
    "content/k/a.md": seite("A").replace("sources: []\n", "sources: []\nvertrauensstufe: erfunden\n"),
    "content/k/ohne.md": "Nur Text.\n",
  });
  brainCli(repo, "aufbereiten");
  assert.equal(kopf(lies(repo, "content/k/a.md")).vertrauensstufe, "ungeprüft");
  assert.equal(lies(repo, "content/k/ohne.md"), "Nur Text.\n");
});

test("okf_version bleibt allein im Kopf der Wurzel-index.md, überlebt aufbereiten und steht sichtbar im Text", () => {
  const repo = neuesRepo({ "content/k/a.md": seite("A") });
  brainCli(repo, "aufbereiten");
  schreibe(repo, {
    "content/index.md": lies(repo, "content/index.md").replace("title: Wiki", "title: Eigener Titel"),
  });
  brainCli(repo, "aufbereiten");
  brainCli(repo, "aufbereiten");
  const wurzel = lies(repo, "content/index.md");
  assert.equal(kopf(wurzel).okf_version, "0.3");
  assert.equal(kopf(wurzel).title, "Eigener Titel");
  assert.match(wurzel, /^OKF 0\.3$/m);
  assert.equal(kopf(lies(repo, "content/k/index.md")).okf_version, undefined);
  assert.doesNotMatch(lies(repo, "content/k/index.md"), /OKF 0\.3/);
  const p = brainCli(repo, "pruefen");
  assert.equal(p.code, 0, p.stdout);
});
