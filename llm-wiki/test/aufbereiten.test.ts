import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { gibtEs, lies, neuesRepo, schreibe, brainCli } from "./hilfen.ts";

function seite(title: string, description: string): string {
  return `---
type: quelle
title: ${title}
description: ${description}
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

Text.
`;
}

function frontmatter(text: string): Record<string, unknown> {
  return parse(text.split("---\n")[1]) as Record<string, unknown>;
}

test("aufbereiten → Root-Index mit okf_version 0.3 und index.md je Ordner mit allen Seiten", () => {
  const repo = neuesRepo({
    "content/quellen/workshop.md": seite("Workshop", "Notizen aus dem Workshop"),
    "content/quellen/alt/archiv.md": seite("Archiv", "Ältere Unterlagen"),
    "content/ziel.md": seite("Ziel", "Wohin das Wiki führt"),
  });

  const r = brainCli(repo, "aufbereiten");

  assert.equal(r.code, 0, r.stderr);
  const root = lies(repo, "content/index.md");
  assert.equal(frontmatter(root).okf_version, "0.3");
  assert.ok(frontmatter(root).title);
  assert.ok(frontmatter(root).description);
  assert.match(root, /^\* \[Quellen\]\(\/quellen\/index\.md\)/m);
  assert.match(root, /^\* \[Ziel\]\(\/ziel\.md\) - Wohin das Wiki führt$/m);

  const quellen = lies(repo, "content/quellen/index.md");
  assert.equal(frontmatter(quellen).okf_version, undefined);
  assert.match(quellen, /^\* \[Workshop\]\(\/quellen\/workshop\.md\) - Notizen aus dem Workshop$/m);
  assert.match(quellen, /^\* \[Alt\]\(\/quellen\/alt\/index\.md\)/m);
  assert.ok(gibtEs(repo, "content/quellen/alt/index.md"));
});

test("aufbereiten ist stabil: zweiter Lauf ändert nichts, pruefen ist danach leer", () => {
  const repo = neuesRepo({ "content/a/seite.md": seite("Seite", "Beschreibung") });
  brainCli(repo, "aufbereiten");
  const vorher = lies(repo, "content/a/index.md") + lies(repo, "content/index.md");

  brainCli(repo, "aufbereiten");

  assert.equal(lies(repo, "content/a/index.md") + lies(repo, "content/index.md"), vorher);
  assert.equal(brainCli(repo, "pruefen").code, 0);
});

test("aufbereiten behält title und description eines Index, überschreibt den Rest", () => {
  const repo = neuesRepo({ "content/a/seite.md": seite("Seite", "Beschreibung") });
  brainCli(repo, "aufbereiten");
  schreibe(repo, {
    "content/index.md": '---\nokf_version: "0.3"\ntitle: Mein Wiki\ndescription: Worum es geht\n---\n\nvon Hand\n',
  });

  brainCli(repo, "aufbereiten");

  const root = lies(repo, "content/index.md");
  assert.equal(frontmatter(root).title, "Mein Wiki");
  assert.equal(frontmatter(root).description, "Worum es geht");
  assert.doesNotMatch(root, /von Hand/);
});
