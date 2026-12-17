// Verweise zwischen Wiki-Seiten (Standard-Markdown-Links) und die Regel quellen-pfade, über ./brain pruefen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli } from "./hilfen.ts";

type Befund = { regel: string; datei: string; meldung: string };

function seite(sources: string, koerper: string): string {
  return `---
type: quelle
title: Verweis
description: Eine Seite mit Verweisen
sources: ${sources}
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${koerper}
`;
}

function befunde(repo: string, regel: string): Befund[] {
  const r = brainCli(repo, "pruefen");
  assert.ok(r.code === 0 || r.code === 1, r.stderr);
  return (JSON.parse(r.stdout) as Befund[]).filter((b) => b.regel === regel);
}

test("verweise sollte einen Link, der content/ verlässt, als Befund melden", () => {
  const repo = neuesRepo({
    "content/a/seite.md": seite("[]", "Siehe [Extern](../../../geheim.md)."),
  });

  const liste = befunde(repo, "verweise");

  assert.deepEqual(
    liste.map((b) => b.meldung),
    ["Verweis verlässt content/: ../../../geheim.md"],
  );
});

test("verweise sollte einen Link mit ungültiger Kodierung unverändert auflösen und als Verweis ins Leere melden", () => {
  const repo = neuesRepo({
    "content/a/seite.md": seite("[]", "Siehe [Kaputt](%E0%A4%A.md)."),
  });

  const liste = befunde(repo, "verweise");

  assert.deepEqual(
    liste.map((b) => b.meldung),
    ["Verweis ins Leere: %E0%A4%A.md"],
  );
});

test("quellen-pfade sollte eine Quelle ohne resource als Befund melden", () => {
  const repo = neuesRepo({
    "content/quellen/ohne.md": seite(
      "\n  - id: ohne\n    x-brain-stelle: Abschnitt 1",
      "Text.[^ohne]\n\n[^ohne]: Quelle",
    ),
  });

  const liste = befunde(repo, "quellen-pfade");

  assert.deepEqual(
    liste.map((b) => b.meldung),
    ["sources[0] ohne resource"],
  );
});
