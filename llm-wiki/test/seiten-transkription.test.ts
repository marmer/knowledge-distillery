// Transkription je Folie oder PDF-Seite (erweitertes Format von `./brain transkription`) und
// Hinweis `bildlastig` in `./brain hinweise`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pdf } from "./pdf.ts";
import { pptx } from "./pptx.ts";
import { lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Hinweis = { regel: string; datei: string; meldung: string };

function fassungVon(repo: string): string {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  return e.fassung;
}

function bildlastig(repo: string): Hinweis[] {
  const r = brainCli(repo, "hinweise");
  assert.equal(r.code, 0, r.stderr);
  return (JSON.parse(r.stdout) as Hinweis[]).filter((h) => h.regel === "bildlastig");
}

function seite(fassung: string, stelle: string, aussage: string): string {
  return `---
type: quelle
title: Vortrag
description: Ein Vortrag
sources:
  - id: v
    resource: ${fassung}
    x-brain-stelle: ${stelle}
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${aussage}[^v]

[^v]: Vortrag, ${stelle}
`;
}

const LANG = "Ein längerer Absatz mit genug Text, damit die Folie nicht als bildlastig gilt, weil sie selbst erzählt.";

test("Folie nur aus Bild (Fußzeile liefert Text) → Hinweis bildlastig; Folie mit Bild und viel Text → keiner", () => {
  const repo = neuesRepo({
    "raw/vortrag.pptx": pptx([
      { titel: "Ist", texte: [LANG], bild: true },
      { titel: "Architektur", bild: true },
      { texte: ["Nur Text"] },
    ]),
  });

  const fassung = fassungVon(repo);
  const liste = bildlastig(repo);

  assert.equal(liste.length, 1);
  assert.equal(liste[0].datei, fassung);
  assert.match(liste[0].meldung, /Folie 2/);
  assert.doesNotMatch(liste[0].meldung, /Folie 1|Folie 3/);
});

test("Transkription je Folie ablegen → Auszug enthält sie unter der Folie, pruefen prüft wörtlich, Hinweis entfällt", () => {
  const repo = neuesRepo({
    "raw/vortrag.pptx": pptx([
      { titel: "Ist", texte: [LANG] },
      { titel: "Architektur", bild: true },
    ]),
    "t.md": "[Stelle: Folie 2]\n\nOracle Forms → Datenbank\nBatch nachts um 02:00\n",
  });
  const fassung = fassungVon(repo);

  const t = brainCli(repo, "transkription", fassung, "t.md");

  assert.equal(t.code, 0, t.stderr);
  assert.equal(lies(repo, fassung.replace(/\.pptx$/, ".transkription.md")), lies(repo, "t.md"));
  const text = lies(repo, brainCli(repo, "auszug", fassung).stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Folie 1 – Ist]", "[Stelle: Folie 2 – Architektur]"]);
  assert.match(text.slice(text.indexOf("[Stelle: Folie 2")), /^Batch nachts um 02:00$/m);
  assert.deepEqual(bildlastig(repo), []);

  schreibe(repo, { "content/quellen/vortrag.md": seite(fassung, "Folie 2", "Der Batch läuft nachts um 02:00.") });
  assert.deepEqual(JSON.parse(brainCli(repo, "pruefen", "content/quellen/vortrag.md").stdout), []);
  schreibe(repo, { "content/quellen/vortrag.md": seite(fassung, "Folie 2", "Der Batch läuft nachts um 03:00.") });
  const schlecht = JSON.parse(brainCli(repo, "pruefen", "content/quellen/vortrag.md").stdout) as { regel: string }[];
  assert.deepEqual(
    schlecht.map((b) => b.regel),
    ["woertlich"],
  );
});

test("PDF-Seite mit Bild und nur Fußzeile → Hinweis; Transkription je Seite macht sie belegbar", () => {
  const repo = neuesRepo({
    "raw/bericht.pdf": pdf([[LANG], ["Seite 2 von 3"], ["Seite 3 von 3"]], [0, 1]),
    "t.md": "[Stelle: Seite 2]\n\nZeitplan: Start Q3 2027\n",
  });
  const fassung = fassungVon(repo);

  const vorher = bildlastig(repo);
  assert.equal(vorher.length, 1);
  assert.match(vorher[0].meldung, /Seite 2/);
  assert.doesNotMatch(vorher[0].meldung, /Seite 1|Seite 3/);

  const t = brainCli(repo, "transkription", fassung, "t.md");

  assert.equal(t.code, 0, t.stderr);
  const text = lies(repo, brainCli(repo, "auszug", fassung).stdout.trim());
  assert.match(text.slice(text.indexOf("[Stelle: Seite 2]")), /^Zeitplan: Start Q3 2027$/m);
  assert.deepEqual(bildlastig(repo), []);
  schreibe(repo, { "content/quellen/bericht.md": seite(fassung, "Seite 2", "Der Start ist Q3 2027 geplant.") });
  assert.deepEqual(JSON.parse(brainCli(repo, "pruefen", "content/quellen/bericht.md").stdout), []);
});

test("auszug meldet bildlastige Seiten direkt (statt erst beim hinweise-Lauf)", () => {
  const repo = neuesRepo({ "raw/bericht.pdf": pdf([[LANG], ["Seite 2 von 3"], ["Seite 3 von 3"]], [0, 1]) });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /Bildlastig ohne Transkription/);
  assert.match(r.stderr, /Seite 2/);
  assert.doesNotMatch(r.stderr, /Seite 3/);
  assert.match(r.stderr, /transkription raw\/fassungen\/bericht\//);

  const liste = brainCliJson<{ bildlastig?: string[] }>(repo, "auszug", fassung, "--stellen");
  assert.deepEqual(liste.bildlastig, ["Seite 2"]);
});

test("auszug nach der Transkription der bildlastigen Seite → keine Meldung mehr", () => {
  const repo = neuesRepo({
    "raw/bericht.pdf": pdf([[LANG], ["Seite 2 von 3"], ["Seite 3 von 3"]], [0, 1]),
    "t.md": "[Stelle: Seite 2]\n\nZeitplan: Start Q3 2027\n",
  });
  const fassung = fassungVon(repo);

  const t = brainCli(repo, "transkription", fassung, "t.md");
  assert.equal(t.code, 0, t.stderr);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /Bildlastig/);
});

test("Transkription mit unbekannter Folie, falscher Art oder Text vor der ersten Marke → Abbruch, nichts abgelegt", () => {
  const repo = neuesRepo({
    "raw/vortrag.pptx": pptx([{ titel: "Ist", bild: true }]),
    "a.md": "[Stelle: Folie 7]\n\nText\n",
    "b.md": "[Stelle: Seite 1]\n\nText\n",
    "c.md": "Text ohne Marke\n",
  });
  const fassung = fassungVon(repo);

  for (const datei of ["a.md", "b.md", "c.md"]) {
    const r = brainCli(repo, "transkription", fassung, datei);
    assert.notEqual(r.code, 0, datei);
    assert.match(r.stderr, /Folie|Stelle/, datei);
  }
  assert.equal(existsSync(join(repo, fassung.replace(/\.pptx$/, ".transkription.md"))), false);
});

test("hinweis bildlastig sollte bei einer beschädigten pptx keinen Hinweis geben; der Befund kommt von auszug", () => {
  const repo = neuesRepo({ "raw/vortrag.pptx": "kein PowerPoint-Paket" });
  const fassung = fassungVon(repo);

  const liste = bildlastig(repo);
  const auszug = brainCli(repo, "auszug", fassung);

  assert.deepEqual(liste, []);
  assert.equal(auszug.code, 3, auszug.stderr);
});

test("hinweis bildlastig sollte bei einer ungültigen Transkriptionsablage die Folie weiter als offen melden", () => {
  const repo = neuesRepo({
    "raw/vortrag.pptx": pptx([
      { titel: "Ist", texte: [LANG] },
      { titel: "Architektur", bild: true },
    ]),
  });
  const fassung = fassungVon(repo);
  schreibe(repo, { [fassung.replace(/\.pptx$/, ".transkription.md")]: "Text ohne Marke\n" });

  const liste = bildlastig(repo);

  assert.equal(liste.length, 1);
  assert.match(liste[0].meldung, /Folie 2/);
  assert.doesNotMatch(liste[0].meldung, /Folie 1/);
});

test("transkription sollte für eine Fassung ohne Transkriptionsbedarf (Markdown) mit klarer Meldung abbrechen", () => {
  const repo = neuesRepo({ "raw/notiz.md": "# Notiz\n\nText.\n", "t.md": "[Stelle: Folie 1]\n\nText\n" });
  const fassung = brainCliJson<{ fassung: string }[]>(repo, "fassungen")[0].fassung;

  const r = brainCli(repo, "transkription", fassung, "t.md");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /braucht keine Transkription/);
});

test("transkription sollte bei einer unzulässigen neuen Fassung die bisherige Transkription unverändert lassen", () => {
  const repo = neuesRepo({
    "raw/vortrag.pptx": pptx([
      { titel: "Ist", texte: [LANG] },
      { titel: "Architektur", bild: true },
    ]),
    "t.md": "[Stelle: Folie 2]\n\nOracle Forms\n",
    "neu.md": "[Stelle: Folie 9]\n\nNicht vorhanden\n",
  });
  const fassung = fassungVon(repo);
  const ablage = fassung.replace(/\.pptx$/, ".transkription.md");
  assert.equal(brainCli(repo, "transkription", fassung, "t.md").code, 0);
  const vorher = lies(repo, ablage);

  const r = brainCli(repo, "transkription", fassung, "neu.md");

  assert.notEqual(r.code, 0);
  assert.equal(lies(repo, ablage), vorher);
});
