// Hinweis `diagramm-ohne-tabelle` (#334): ein Mermaid-Diagramm auf einer arc42-Seite braucht eine Tabelle daneben.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Hinweis = { regel: string; datei: string; meldung: string };

function seite(typ: string, text: string): string {
  const kapitel = typ === "arc42" ? "x-brain-kapitel: 3\n" : "";
  return `---
type: ${typ}
title: Seite
description: Eine Seite
sources: []
${kapitel}generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${text}
`;
}

const DIAGRAMM = "```mermaid\nflowchart LR\n  A[Alpha] --> B[Beta]\n```";
const TABELLE = "| Name | Aufgabe |\n|---|---|\n| Alpha | Quelle |";

function meldungen(dateien: Record<string, string>): Hinweis[] {
  const repo = neuesRepo(dateien);
  schreibe(repo, { "content/arc42/.gitkeep": "" });
  brainCliJson(repo, "aufbereiten");
  const r = brainCli(repo, "hinweise");
  assert.equal(r.code, 0, r.stderr);
  return (JSON.parse(r.stdout) as Hinweis[]).filter((h) => h.regel === "diagramm-ohne-tabelle");
}

const PFAD = "content/arc42/03-kontextabgrenzung/kontext.md";

test("arc42-Seite mit Mermaid-Diagramm ohne Tabelle → Hinweis diagramm-ohne-tabelle", () => {
  const liste = meldungen({ [PFAD]: seite("arc42", `## Kontext\n\n${DIAGRAMM}`) });
  assert.deepEqual(
    liste.map((h) => h.datei),
    [PFAD],
  );
  assert.match(liste[0].meldung, /Tabelle/);
});

test("arc42-Seite mit Diagramm und Tabelle → kein Hinweis", () => {
  assert.deepEqual(meldungen({ [PFAD]: seite("arc42", `${DIAGRAMM}\n\n${TABELLE}`) }), []);
});

test("arc42-Seite ohne Diagramm → kein Hinweis; Diagramm auf Fachseite → kein Hinweis", () => {
  assert.deepEqual(
    meldungen({
      [PFAD]: seite("arc42", "Nur Text."),
      "content/komponenten/a.md": seite("komponente", DIAGRAMM),
    }),
    [],
  );
});
