// Widerspruchsmarken und Prüfkorb (ADR 0004): `aufbereiten` sammelt die Marken aller Seiten
// in content/pruefkorb.md. Synthetische Seiten, nur über ./brain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { lies, neuesRepo, schreibe, brainCli } from "./hilfen.ts";

function seite(title: string, text = "Text."): string {
  return `---
type: fachbegriff
title: ${title}
description: Beschreibung von ${title}
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${text}
`;
}

function frontmatter(text: string): Record<string, unknown> {
  return parse(text.split("---\n")[1]) as Record<string, unknown>;
}

test("ohne Marken → leerer Prüfkorb als gültige Seite, im Root-Index verlinkt", () => {
  const repo = neuesRepo({ "content/fachbegriffe/a.md": seite("A") });

  const r = brainCli(repo, "aufbereiten");

  assert.equal(r.code, 0, r.stderr);
  const korb = lies(repo, "content/pruefkorb.md");
  assert.equal(frontmatter(korb).type, "pruefkorb");
  assert.match(korb, /Keine offenen Marken/);
  assert.doesNotMatch(korb, /^\* /m);
  assert.match(lies(repo, "content/index.md"), /^\* \[Prüfkorb\]\(\/pruefkorb\.md\)/m);
  const p = brainCli(repo, "pruefen");
  assert.equal(p.code, 0, p.stdout);
});

const WIDERSPRUCH = `Das Altsystem hat Nachbarsysteme.

> [!widerspruch] W-1 Widerspruch: Anzahl der Nachbarsysteme
> Workshop A nennt drei Nachbarsysteme, Dokument B nennt vier.`;

const UNBELEGT = `- Ablösung
  > [!unbelegt] U-1 Nicht belegt: Ablösetermin
  > Das Altsystem wird 2027 abgelöst. Grund: Die Stelle nennt die Ablösung nur als geplant.`;

test("aufbereiten listet jede Marke nach Art mit Verweis auf ihre Seite; pruefen bleibt leer", () => {
  const repo = neuesRepo({
    "content/komponenten/altsystem.md": seite("Altsystem", WIDERSPRUCH),
    "content/prozesse/abloesung.md": seite("Ablösung", UNBELEGT),
    "content/fachbegriffe/ohne.md": seite("Ohne Marke", "> Ein gewöhnliches Zitat."),
  });

  brainCli(repo, "aufbereiten");

  const korb = lies(repo, "content/pruefkorb.md");
  assert.match(
    korb,
    /## Widersprüche \(1\)\n\n\* \*\*W-1 – Anzahl der Nachbarsysteme\*\*\n {2}\* \[Altsystem\]\(\/komponenten\/altsystem\.md\) - Workshop A nennt drei Nachbarsysteme, Dokument B nennt vier\.$/m,
  );
  assert.match(
    korb,
    /## Nicht belegt \(1\)\n\n\* \*\*U-1 – Ablösetermin\*\*\n {2}\* \[Ablösung\]\(\/prozesse\/abloesung\.md\) - Das Altsystem wird 2027 abgelöst\./m,
  );
  assert.doesNotMatch(korb, /Ohne Marke|Keine offenen Marken/);
  const p = brainCli(repo, "pruefen");
  assert.equal(p.code, 0, p.stdout);
});

test("Marke entfernt (Widerspruch aufgelöst) → verschwindet beim nächsten aufbereiten aus dem Prüfkorb", () => {
  const repo = neuesRepo({ "content/komponenten/altsystem.md": seite("Altsystem", WIDERSPRUCH) });
  brainCli(repo, "aufbereiten");
  schreibe(repo, { "content/komponenten/altsystem.md": seite("Altsystem", "Das Altsystem hat vier Nachbarsysteme.") });

  brainCli(repo, "aufbereiten");

  const korb = lies(repo, "content/pruefkorb.md");
  assert.doesNotMatch(korb, /Altsystem/);
  assert.match(korb, /Keine offenen Marken/);
});

test("Fußnoten in der Marke bleiben auf der Seite und erscheinen nicht im Prüfkorb", () => {
  const repo = neuesRepo({
    "content/komponenten/altsystem.md": seite(
      "Altsystem",
      "> [!widerspruch] Anzahl\n> Workshop A nennt drei[^a-1], Dokument B vier[^b-2].",
    ),
  });

  brainCli(repo, "aufbereiten");

  const korb = lies(repo, "content/pruefkorb.md");
  assert.match(korb, /Workshop A nennt drei, Dokument B vier\./);
  assert.doesNotMatch(korb, /\[\^/);
});

test("neue Marke ohne aufbereiten → pruefen meldet veralteten Prüfkorb; stabil ohne Änderung", () => {
  const repo = neuesRepo({ "content/komponenten/altsystem.md": seite("Altsystem") });
  brainCli(repo, "aufbereiten");
  const vorher = lies(repo, "content/pruefkorb.md");
  brainCli(repo, "aufbereiten");
  assert.equal(lies(repo, "content/pruefkorb.md"), vorher);

  schreibe(repo, { "content/komponenten/altsystem.md": seite("Altsystem", WIDERSPRUCH) });
  const r = brainCli(repo, "pruefen");

  assert.equal(r.code, 1);
  const befunde = JSON.parse(r.stdout) as { regel: string; datei: string }[];
  assert.deepEqual(
    befunde.map((b) => [b.regel, b.datei]),
    [["pruefkorb-aktuell", "content/pruefkorb.md"]],
  );
});

test("Prüfkorb sollte den Titel einer Marke mit Leerraum im Kopf und vor Satzzeichen glätten", () => {
  const repo = neuesRepo({
    "content/komponenten/altsystem.md": seite(
      "Altsystem",
      "> [!widerspruch]   \t W-1    Anzahl   der Nachbarsysteme ,  nennt drei\n> Workshop A nennt drei.\n",
    ),
  });

  brainCli(repo, "aufbereiten");

  assert.match(lies(repo, "content/pruefkorb.md"), /^\* \*\*W-1 – Anzahl der Nachbarsysteme, nennt drei\*\*$/m);
});
