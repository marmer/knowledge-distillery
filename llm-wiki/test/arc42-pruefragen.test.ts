// arc42-Prüffragen (#330): Daten je Kapitel, Ausgabe als JSON, Überschreiben/Ergänzen über die Ziel-Seite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

type Eintrag = {
  kapitel: number;
  titel: string;
  zweck: string;
  standardform: string;
  darstellung: string;
  pruefFragen: string[];
  abweichung: "keine" | "ergaenzt" | "ueberschrieben";
};

function ziel(rumpf: string): string {
  return `---
type: ziel
title: Ziel
description: Ziel
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
x-brain-ziel-stand: 1
---

## Ziel

Text.

${rumpf}
`;
}

test("arc42-pruefragen → alle zwölf Kapitel; Kapitel 1–4 mit Zweck, Standardform, Prüffragen und Darstellung", () => {
  const repo = neuesRepo();
  const alle = brainCliJson<Eintrag[]>(repo, "arc42-pruefragen");

  assert.deepEqual(
    alle.map((e) => e.kapitel),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  );
  assert.equal(alle[0]?.titel, "Einführung und Ziele");
  for (const e of alle.slice(0, 4)) {
    assert.ok(e.zweck && e.standardform && e.darstellung, `Kapitel ${e.kapitel}: Felder gefüllt`);
    assert.ok(e.pruefFragen.length >= 3, `Kapitel ${e.kapitel}: Prüffragen`);
    assert.equal(e.abweichung, "keine");
  }
  for (const e of alle.slice(4)) assert.ok(Array.isArray(e.pruefFragen));
});

test("arc42-pruefragen → Kapitel 3 verlangt Richtung, Technologie, Takt, Verantwortlichen und Beleg je Nachbarsystem", () => {
  const e = brainCliJson<Eintrag[]>(neuesRepo(), "arc42-pruefragen", "3");
  assert.equal(e.length, 1);
  const text = [e[0]?.standardform, ...(e[0]?.pruefFragen ?? [])].join(" ");
  for (const wort of ["Richtung", "Technologie", "Takt", "Verantwortlich", "Beleg"]) {
    assert.ok(text.includes(wort), wort);
  }
});

test("arc42-pruefragen → Kapitel 1 nennt Qualitätsziele, Kapitel 2 Rahmenbedingungen", () => {
  const alle = brainCliJson<Eintrag[]>(neuesRepo(), "arc42-pruefragen");
  assert.match(JSON.stringify(alle[0]), /Qualitätsziel/);
  assert.match(JSON.stringify(alle[1]), /Rahmenbedingung/);
});

test("arc42-pruefragen → Ziel-Seite ergänzt Prüffragen (Standard bleibt)", () => {
  const standard = brainCliJson<Eintrag[]>(neuesRepo(), "arc42-pruefragen", "3")[0]!;
  const repo = neuesRepo({
    "content/ziel.md": ziel(
      "## arc42-Prüffragen\n\n### Kapitel 3\n\n- Welche Nachbarsysteme sind sicherheitskritisch?\n- Gibt es einen Fallback?\n",
    ),
  });
  const e = brainCliJson<Eintrag[]>(repo, "arc42-pruefragen", "3")[0]!;
  assert.equal(e.abweichung, "ergaenzt");
  assert.deepEqual(e.pruefFragen, [
    ...standard.pruefFragen,
    "Welche Nachbarsysteme sind sicherheitskritisch?",
    "Gibt es einen Fallback?",
  ]);
});

test("arc42-pruefragen → Ziel-Seite überschreibt Prüffragen; andere Kapitel bleiben", () => {
  const repo = neuesRepo({
    "content/ziel.md": ziel("## arc42-Prüffragen\n\n### Kapitel 2 (überschreiben)\n\n- Nur diese Frage?\n"),
  });
  const alle = brainCliJson<Eintrag[]>(repo, "arc42-pruefragen");
  assert.deepEqual(alle[1]?.pruefFragen, ["Nur diese Frage?"]);
  assert.equal(alle[1]?.abweichung, "ueberschrieben");
  assert.equal(alle[0]?.abweichung, "keine");
});

test("arc42-pruefragen → unbekanntes Kapitel und Fremdargumente brechen ab", () => {
  const repo = neuesRepo();
  assert.equal(brainCli(repo, "arc42-pruefragen", "13").code, 2);
  assert.equal(brainCli(repo, "arc42-pruefragen", "x").code, 2);
});
