// Ablösung (OKF §5.4, §6.2): pruefen meldet unbekannten status und toten Nachfolger, hinweise nennt Ablösungs-Unstimmigkeiten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli } from "./hilfen.ts";
import { abloesung } from "../src/hinweise/abloesung.ts";
import { erwarteteErsetztHinweise, mitErsetztHinweis } from "../src/wiki/abloesung.ts";
import { ladeSeite } from "../src/wiki/seiten.ts";

type Fund = { regel: string; datei: string; meldung: string };

function seite(felder: string, text = "Text."): string {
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

function lauf(befehl: "pruefen" | "hinweise", dateien: Record<string, string>): Fund[] {
  const repo = neuesRepo(dateien);
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const r = brainCli(repo, befehl);
  if (befehl === "hinweise") assert.equal(r.code, 0, r.stderr);
  return JSON.parse(r.stdout) as Fund[];
}

const regeln = (liste: Fund[], name: string) => liste.filter((f) => f.regel === name);
const dateien = (liste: Fund[]) => liste.map((f) => f.datei);

test("pruefen: unbekannter status → Befund status-wert; draft, stable, deprecated, fehlend → keiner", () => {
  const schlecht = regeln(lauf("pruefen", { "content/a.md": seite("status: veraltet\n") }), "status-wert");
  assert.deepEqual(dateien(schlecht), ["content/a.md"]);
  assert.match(schlecht[0].meldung, /veraltet/);
  for (const zeile of ["status: draft\n", "status: stable\n", "status: deprecated\n", ""])
    assert.deepEqual(regeln(lauf("pruefen", { "content/a.md": seite(zeile) }), "status-wert"), [], zeile);
});

test("pruefen: superseded_by auf nicht vorhandene Seite → Befund superseded-by-ziel; vorhandene Seite, leer → keiner", () => {
  const alt = (z: string) => ({ "content/alt.md": seite(`status: deprecated\n${z}`), "content/neu.md": seite("") });
  const schlecht = regeln(lauf("pruefen", alt("superseded_by: /gibtesnicht.md\n")), "superseded-by-ziel");
  assert.deepEqual(dateien(schlecht), ["content/alt.md"]);
  for (const z of ["superseded_by: /neu.md\n", "superseded_by: /neu\n", "superseded_by:\n", ""])
    assert.deepEqual(regeln(lauf("pruefen", alt(z)), "superseded-by-ziel"), [], z);
});

test("hinweise: deprecated ohne superseded_by → Hinweis abgeloest-ohne-nachfolger", () => {
  const liste = lauf("hinweise", { "content/alt.md": seite("status: deprecated\n") });
  assert.deepEqual(dateien(regeln(liste, "abgeloest-ohne-nachfolger")), ["content/alt.md"]);
  const gut = lauf("hinweise", {
    "content/alt.md": seite("status: deprecated\nsuperseded_by: /neu.md\n"),
    "content/neu.md": seite("status: stable\n"),
  });
  assert.deepEqual(regeln(gut, "abgeloest-ohne-nachfolger"), []);
});

test("hinweise: superseded_by ohne status deprecated → Hinweis nachfolger-ohne-deprecated", () => {
  const dat = (s: string) => ({
    "content/alt.md": seite(`${s}superseded_by: /neu.md\n`),
    "content/neu.md": seite(""),
  });
  assert.deepEqual(dateien(regeln(lauf("hinweise", dat("status: stable\n")), "nachfolger-ohne-deprecated")), [
    "content/alt.md",
  ]);
  assert.deepEqual(dateien(regeln(lauf("hinweise", dat("")), "nachfolger-ohne-deprecated")), ["content/alt.md"]);
  assert.deepEqual(regeln(lauf("hinweise", dat("status: deprecated\n")), "nachfolger-ohne-deprecated"), []);
});

test("hinweise: Inhaltsseite verweist auf ersetzte Seite → Hinweis verweis-auf-abgeloeste mit Nachfolger", () => {
  const dat = {
    "content/alt.md": seite("status: deprecated\nsuperseded_by: /neu.md\n"),
    "content/neu.md": seite(""),
    "content/nutzer.md": seite("", "Siehe [alt](/alt.md)."),
    "content/gut.md": seite("", "Siehe [neu](/neu.md)."),
  };
  const liste = regeln(lauf("hinweise", dat), "verweis-auf-abgeloeste");
  assert.deepEqual(dateien(liste), ["content/nutzer.md"]);
  assert.match(liste[0].meldung, /neu\.md/);
});

test("hinweise: eine Inhaltsseite ohne Frontmatter bricht nicht ab", () => {
  const liste = lauf("hinweise", {
    "content/ohne.md": "Nur Text.\n",
    "content/alt.md": seite("status: deprecated\nsuperseded_by: /neu.md\n"),
    "content/neu.md": seite(""),
  });

  assert.deepEqual(regeln(liste, "abgeloest-ohne-nachfolger"), []);
});

test("hinweise: deprecated mit leerem oder nur aus Leerraum bestehendem superseded_by → Hinweis abgeloest-ohne-nachfolger", () => {
  for (const zeile of ["superseded_by:\n", 'superseded_by: "  "\n']) {
    const liste = lauf("hinweise", { "content/alt.md": seite(`status: deprecated\n${zeile}`) });

    assert.deepEqual(dateien(regeln(liste, "abgeloest-ohne-nachfolger")), ["content/alt.md"], zeile);
  }
});

test("hinweise: eine ersetzte Seite gilt nicht als Verweisquelle, auch wenn sie auf eine andere ersetzte Seite zeigt", () => {
  const liste = lauf("hinweise", {
    "content/alt.md": seite("status: deprecated\nsuperseded_by: /neu.md\n", "Siehe [alt2](/alt2.md)."),
    "content/alt2.md": seite("status: deprecated\nsuperseded_by: /neu.md\n"),
    "content/neu.md": seite(""),
  });

  assert.deepEqual(regeln(liste, "verweis-auf-abgeloeste"), []);
});

/** Wiki-Stand für die Funktionen direkt (ohne CLI): Seiten werden aus einem frischen Repo gelesen. */
function stand(dateien: Record<string, string>) {
  const wurzel = neuesRepo(dateien);
  return { wurzel, seiten: Object.keys(dateien).map((d) => ladeSeite(wurzel, d)) };
}

test("hinweise: ohne ersetzte Seite und bei Verweisen auf normale oder externe Ziele kein Befund", () => {
  const wiki = stand({
    "content/neu.md": seite(""),
    "content/nutzer.md": seite("", "Siehe [neu](/neu.md) und [Quelle](https://example.org/a)."),
  });
  assert.deepEqual(abloesung.finde(wiki), []);
});

test("ersetzt-Erwartung: nur Inhaltsseiten mit geänderttem Text, aufbauend auf der übergebenen Grundlage", () => {
  const alt = seite("status: deprecated\nsuperseded_by: /neu.md\n");
  const wiki = stand({
    "content/alt.md": alt,
    "content/neu.md": seite(""),
    "content/index.md": seite("status: deprecated\nsuperseded_by: /neu.md\n"),
    "content/stabil.md": seite("status: stable\n"),
  });
  const basis = new Map([
    [
      "content/alt.md",
      alt.replace("status: deprecated\n", "status: deprecated\nvertrauensstufe: maschinell bestätigt\n"),
    ],
  ]);
  const erwartet = erwarteteErsetztHinweise(wiki.wurzel, wiki.seiten, basis);
  assert.deepEqual([...erwartet.keys()], ["content/alt.md"]);
  const text = erwartet.get("content/alt.md") ?? "";
  assert.match(text, /^vertrauensstufe: maschinell bestätigt$/m);
  assert.match(text, /Ersetzt durch \[\/neu\.md\]/);
});

test("Ersetzt-Hinweis: Text mit Frontmatter-artiger Zeile ohne Frontmatter bleibt unverändert", () => {
  const text = " ---\nx\n---\nText.\n";
  const wiki = stand({ "content/ohne.md": text });
  const seite1 = wiki.seiten[0];
  assert.equal(mitErsetztHinweis(wiki.wurzel, seite1, text), text);
});

test("Ersetzt-Hinweis: eingerückte Zeile im Frontmatter ist kein Abschluss, der Hinweis steht nach dem echten Abschluss", () => {
  const text = `---
type: fachbegriff
title: Begriff
description: |
  Zeile
  ---
  Weiter
status: deprecated
superseded_by: /neu.md
generated:
  by: test/0
  at: 2026-03-01T10:00:00Z
---

Text.
`;
  const wiki = stand({ "content/alt.md": text, "content/neu.md": seite("") });
  assert.equal(
    mitErsetztHinweis(wiki.wurzel, wiki.seiten[0], text),
    text.replace(
      "\n---\n\nText.",
      "\n---\n\n<!-- abgeleitet: ersetzt -->\n> [!warning] Ersetzt durch [/neu.md](/neu.md)\n\nText.",
    ),
  );
});

test("Ersetzt-Hinweis: Leerraumzeilen vor und nach einem alten Hinweis gehen beim Ersetzen mit weg", () => {
  const alt = seite("status: deprecated\nsuperseded_by: /neu.md\n");
  const wiki = stand({ "content/alt.md": alt, "content/neu.md": seite("") });
  const mitAltemHinweis = `---
type: fachbegriff
title: Begriff
description: Ein Begriff
sources: []
generated:
  by: test/0
  at: 2026-03-01T10:00:00Z
status: deprecated
superseded_by: /neu.md
---

   
<!-- abgeleitet: ersetzt -->
> [!warning] Ersetzt durch [/neu.md](/neu.md)
   
Text.
`;
  const sauber = mitAltemHinweis.replace(
    "   \n<!-- abgeleitet: ersetzt -->\n> [!warning] Ersetzt durch [/neu.md](/neu.md)\n   \n",
    "<!-- abgeleitet: ersetzt -->\n> [!warning] Ersetzt durch [/neu.md](/neu.md)\n\n",
  );
  assert.equal(mitErsetztHinweis(wiki.wurzel, wiki.seiten[0], mitAltemHinweis), sauber);
});
