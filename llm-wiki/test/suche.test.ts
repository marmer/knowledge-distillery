import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

type Treffer = { datei: string; titel: string; punkte: number; felder: string[]; stelle: string };
type Ergebnis = { anfrage: string; begriffe: string[]; anzahl: number; treffer: Treffer[] };

function seite(title: string, description: string, rumpf: string): string {
  return `---
type: komponente
title: ${title}
description: ${description}
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${rumpf}
`;
}

const repo = () =>
  neuesRepo({
    "content/komponenten/titel.md": seite("Rechnungsmodul", "Etwas anderes.", "Nichts Besonderes."),
    "content/komponenten/beschreibung.md": seite(
      "Anderes",
      "Das Rechnungsmodul stellt Rechnungen aus.",
      "Nichts Besonderes.",
    ),
    "content/komponenten/text.md": seite(
      "Drittes",
      "Nur eine Beschreibung.",
      "Erster Absatz ohne Bezug.\n\nIm Betrieb erzeugt das Rechnungsmodul jede Nacht einen Export.\n",
    ),
    "content/personen/umlaut.md": seite(
      "Größe der Straße",
      "Ärger über Übergabe.",
      "Die ÜBERGABE erfolgt in der Straße.",
    ),
    "content/index.md":
      "---\ntype: index\ntitle: Index\ndescription: x\n---\n\n* [Rechnungsmodul](/komponenten/titel.md)\n",
  });

test("suche → Titel vor Beschreibung vor Text, mit Pfad, Titel, Feldern und Textstelle", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "Rechnungsmodul");

  assert.deepEqual(
    e.treffer.map((t) => t.datei),
    ["content/komponenten/titel.md", "content/komponenten/beschreibung.md", "content/komponenten/text.md"],
  );
  assert.equal(e.anzahl, 3);
  assert.deepEqual(e.begriffe, ["rechnungsmodul"]);
  assert.equal(e.treffer[0]!.titel, "Rechnungsmodul");
  assert.deepEqual(e.treffer[0]!.felder, ["titel"]);
  assert.deepEqual(e.treffer[1]!.felder, ["beschreibung"]);
  assert.deepEqual(e.treffer[2]!.felder, ["text"]);
  assert.ok(e.treffer[0]!.punkte > e.treffer[1]!.punkte && e.treffer[1]!.punkte > e.treffer[2]!.punkte);
  assert.match(e.treffer[2]!.stelle, /das Rechnungsmodul jede Nacht einen Export/);
  assert.doesNotMatch(e.treffer[2]!.stelle, /Erster Absatz/);
});

test("suche → mehrere Begriffe müssen alle vorkommen", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "rechnungsmodul", "export");
  assert.deepEqual(
    e.treffer.map((t) => t.datei),
    ["content/komponenten/text.md"],
  );
});

test("suche → Groß-/Kleinschreibung und Umlaute: Übergabe findet ÜBERGABE, übergabe und Ubergabe", () => {
  for (const anfrage of ["übergabe", "ÜBERGABE", "Ubergabe"]) {
    const e = brainCliJson<Ergebnis>(repo(), "suche", anfrage);
    assert.deepEqual(
      e.treffer.map((t) => t.datei),
      ["content/personen/umlaut.md"],
      anfrage,
    );
  }
  const strasse = brainCliJson<Ergebnis>(repo(), "suche", "STRASSE");
  assert.deepEqual(
    strasse.treffer.map((t) => t.datei),
    ["content/personen/umlaut.md"],
  );
});

test("suche → Indizes und das Frontmatter selbst zählen nicht", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "komponente");
  assert.equal(e.anzahl, 0);
  const index = brainCliJson<Ergebnis>(repo(), "suche", "Index");
  assert.equal(index.anzahl, 0);
});

test("suche → kein Treffer: Exit-Code 0, leere Trefferliste", () => {
  const r = brainCli(repo(), "suche", "gibtesnicht");
  assert.equal(r.code, 0);
  const e = JSON.parse(r.stdout) as Ergebnis;
  assert.equal(e.anzahl, 0);
  assert.deepEqual(e.treffer, []);
});

test("suche → leere Anfrage bricht mit Meldung ab", () => {
  for (const argumente of [[], ["  "], [""]]) {
    const r = brainCli(repo(), "suche", ...argumente);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /Suchbegriff/);
  }
});

test("suche → --max begrenzt die Ausgabe, anzahl nennt alle Treffer", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "--max", "2", "Rechnungsmodul");
  assert.equal(e.treffer.length, 2);
  assert.equal(e.anzahl, 3);
  assert.equal(brainCli(repo(), "suche", "--max", "0", "x").code, 2);
});

test("suche → steht in der Hilfe", () => {
  assert.match(brainCli(neuesRepo(), "--help").stdout, /suche <begriffe>/);
});
