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

test("suche sollte ein Titel-Feld, das kein Text ist, nicht als Objekttext treffen lassen", () => {
  const mit = neuesRepo({
    "content/komponenten/mapping.md":
      "---\ntype: komponente\ntitle:\n  schluessel: wert\ndescription: Etwas.\nsources: []\ngenerated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\nNichts Besonderes.\n",
    "content/index.md": "---\ntype: index\ntitle: Index\ndescription: x\n---\n\n* [Mapping](/komponenten/mapping.md)\n",
  });

  const e = brainCliJson<Ergebnis>(mit, "suche", "object");

  assert.equal(e.anzahl, 0);
});

test("suche sollte Treffer nach Titel vor Beschreibung vor Text reihen, mit Pfad, Titel, Feldern und Textstelle", () => {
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

test("suche sollte nur Seiten finden, auf denen alle Begriffe vorkommen", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "rechnungsmodul", "export");
  assert.deepEqual(
    e.treffer.map((t) => t.datei),
    ["content/komponenten/text.md"],
  );
});

test("suche sollte Groß-/Kleinschreibung und Umlaute ignorieren: Übergabe findet ÜBERGABE, übergabe und Ubergabe", () => {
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

test("suche sollte Indizes und das Frontmatter nicht durchsuchen", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "komponente");
  assert.equal(e.anzahl, 0);
  const index = brainCliJson<Ergebnis>(repo(), "suche", "Index");
  assert.equal(index.anzahl, 0);
});

test("suche sollte bei keinem Treffer mit Exit-Code 0 und leerer Trefferliste antworten", () => {
  const r = brainCli(repo(), "suche", "gibtesnicht");
  assert.equal(r.code, 0);
  const e = JSON.parse(r.stdout) as Ergebnis;
  assert.equal(e.anzahl, 0);
  assert.deepEqual(e.treffer, []);
});

test("suche sollte bei einer leeren Anfrage mit Meldung abbrechen", () => {
  for (const argumente of [[], ["  "], [""]]) {
    const r = brainCli(repo(), "suche", ...argumente);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /Suchbegriff/);
  }
});

test("suche sollte --max begrenzen und anzahl alle Treffer nennen lassen", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "--max", "2", "Rechnungsmodul");
  assert.equal(e.treffer.length, 2);
  assert.equal(e.anzahl, 3);
  assert.equal(brainCli(repo(), "suche", "--max", "0", "x").code, 2);
});

test("suche sollte ohne --max höchstens zehn Treffer ausgeben, anzahl nennt alle", () => {
  const seiten = Object.fromEntries(
    Array.from({ length: 11 }, (_, i) => [
      `content/sammlung/seite-${String(i).padStart(2, "0")}.md`,
      seite(`Seite ${i}`, "Nichts.", "Ein Rechnungsmodul."),
    ]),
  );

  const e = brainCliJson<Ergebnis>(neuesRepo(seiten), "suche", "Rechnungsmodul");

  assert.equal(e.anzahl, 11);
  assert.equal(e.treffer.length, 10);
});

test("suche sollte eine Anfrage in einem Argument wie mehrere Begriffe behandeln", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "rechnungsmodul export");

  assert.deepEqual(e.begriffe, ["rechnungsmodul", "export"]);
  assert.deepEqual(
    e.treffer.map((t) => t.datei),
    ["content/komponenten/text.md"],
  );
});

test("suche sollte bei einem unbekannten Schalter mit Abbruch antworten", () => {
  const r = brainCli(repo(), "suche", "--foo", "Rechnungsmodul");

  assert.equal(r.code, 2);
  assert.match(r.stderr, /Unbekannte Option: --foo/);
});

test("suche sollte bei einem --max ohne ganze Zahl ab 1 mit Abbruch antworten", () => {
  for (const argumente of [["--max"], ["--max", "abc"], ["--max", "1.5"], ["--max", "-2"]]) {
    const r = brainCli(repo(), "suche", ...argumente, "Rechnungsmodul");
    assert.equal(r.code, 2, argumente.join(" "));
    assert.match(r.stderr, /--max erwartet eine ganze Zahl ab 1/, argumente.join(" "));
  }
});

test("suche sollte die Textstelle im Original zeigen, auch wenn der Begriff gefaltet gesucht wird", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "ubergabe");

  assert.equal(e.treffer[0]!.stelle, "Die ÜBERGABE erfolgt in der Straße.");
});

test("suche sollte bei einer langen Fundstelle den Ausschnitt kürzen und mit … markieren", () => {
  const absatz = `${"Wort ".repeat(60)}Rechnungsmodul ${"weiter ".repeat(60)}`.trim();
  const e = brainCliJson<Ergebnis>(
    neuesRepo({ "content/lang.md": seite("Lang", "Nichts.", absatz) }),
    "suche",
    "Rechnungsmodul",
  );

  const stelle = e.treffer[0]!.stelle;
  assert.match(stelle, /^… /);
  assert.match(stelle, / …$/);
  assert.match(stelle, /Rechnungsmodul/);
  assert.ok(stelle.length <= 164, `Länge ${stelle.length}`);
});

test("suche sollte bei einem reinen Titeltreffer die Beschreibung als Stelle nennen", () => {
  const e = brainCliJson<Ergebnis>(repo(), "suche", "rechnungsmodul");

  const titel = e.treffer.find((t) => t.datei === "content/komponenten/titel.md");
  assert.equal(titel?.stelle, "Etwas anderes.");
});

test("suche sollte den Text höchstens zehnmal werten, damit lange Seiten nicht allein durch Länge gewinnen", () => {
  const e = brainCliJson<Ergebnis>(
    neuesRepo({
      "content/b/viel.md": seite("Ohne Treffer", "Nichts.", "Rechnungsmodul ".repeat(30)),
      "content/a/zehn.md": seite("Ohne Treffer", "Nichts.", "Rechnungsmodul ".repeat(10)),
    }),
    "suche",
    "Rechnungsmodul",
  );

  assert.deepEqual(
    e.treffer.map((t) => t.datei),
    ["content/a/zehn.md", "content/b/viel.md"],
  );
  assert.equal(e.treffer[0]!.punkte, e.treffer[1]!.punkte);
});

test("suche sollte bei gleicher Punktzahl nach dem Pfad sortieren", () => {
  const e = brainCliJson<Ergebnis>(
    neuesRepo({
      "content/b/zwei.md": seite("Gleich", "Nichts.", "Nichts."),
      "content/a/eins.md": seite("Gleich", "Nichts.", "Nichts."),
    }),
    "suche",
    "gleich",
  );

  assert.deepEqual(
    e.treffer.map((t) => t.datei),
    ["content/a/eins.md", "content/b/zwei.md"],
  );
  assert.equal(e.treffer[0]!.punkte, e.treffer[1]!.punkte);
});

test("suche sollte Seiten ohne Beschreibung über Titel und Text finden", () => {
  const ohneBeschreibung = [
    "---",
    "type: komponente",
    "title: Ohne Beschreibung",
    "sources: []",
    "generated:",
    "  by: test/0",
    "  at: 2026-01-01T00:00:00Z",
    "---",
    "",
    "Der Rechnungsmodul läuft.",
    "",
  ].join("\n");

  const e = brainCliJson<Ergebnis>(
    neuesRepo({ "content/ohne.md": ohneBeschreibung }),
    "suche",
    "ohne",
    "rechnungsmodul",
  );

  assert.deepEqual(
    e.treffer.map((t) => t.datei),
    ["content/ohne.md"],
  );
  assert.deepEqual(e.treffer[0]!.felder, ["titel", "text"]);
  assert.equal(e.treffer[0]!.stelle, "Der Rechnungsmodul läuft.");
});

test("suche sollte in der Hilfe stehen", () => {
  assert.match(brainCli(neuesRepo(), "--help").stdout, /suche <begriffe>/);
});
