// arc42-Bereich (#328): Kapitel-Baum, Seitentyp mit Kapitelfeld, abgeleitete Übersicht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gibtEs, lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

const KAPITEL = [
  "01-einfuehrung-und-ziele",
  "02-randbedingungen",
  "03-kontextabgrenzung",
  "04-loesungsstrategie",
  "05-bausteinsicht",
  "06-laufzeitsicht",
  "07-verteilungssicht",
  "08-querschnittliche-konzepte",
  "09-architekturentscheidungen",
  "10-qualitaetsanforderungen",
  "11-risiken-und-technische-schulden",
  "12-glossar",
];

type Befund = { regel: string; datei: string; meldung: string };

function arc42Seite(titel: string, kapitel: unknown, text: string): string {
  const feld = kapitel === undefined ? "" : `x-brain-kapitel: ${JSON.stringify(kapitel)}\n`;
  return `---
type: arc42
title: ${titel}
description: Beschreibung von ${titel}
sources: []
${feld}generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${text}
`;
}

const KONTEXT = `Einleitung zum Kontext.

## Nachbarsysteme

\`\`\`mermaid
flowchart LR
  A[Alpha] --> B[Beta]
\`\`\`

| Nachbar | Richtung | Beleg |
|---|---|---|
| Beta | Alpha → Beta | [^a] |
| Gamma | beide | |

[^a]: Platzhalter
`;

/** Repo mit leerem arc42-Bereich (nur der Ordner), aufbereitet. */
function repoMitBereich(dateien: Record<string, string> = {}): string {
  const repo = neuesRepo(dateien);
  schreibe(repo, { "content/arc42/.gitkeep": "" });
  brainCliJson(repo, "aufbereiten");
  return repo;
}

function pruefe(repo: string, regel?: string): Befund[] {
  const r = brainCli(repo, "pruefen");
  const befunde = JSON.parse(r.stdout) as Befund[];
  return regel ? befunde.filter((b) => b.regel === regel) : befunde;
}

/** Zeile der Übersichtstabelle zu einem Kapitel (1–12) als Zellen. */
function zeile(repo: string, nr: number): string[] {
  const z = lies(repo, "content/arc42/index.md")
    .split("\n")
    .find((l) => l.startsWith(`| ${nr} |`));
  assert.ok(z, `Zeile für Kapitel ${nr} fehlt`);
  return z
    .split("|")
    .slice(1, -1)
    .map((c) => c.trim());
}

test("aufbereiten: leerer Bereich → zwölf Kapitelordner und Übersicht mit zwölf leeren Kapiteln", () => {
  const repo = repoMitBereich();

  for (const ordner of KAPITEL) assert.ok(gibtEs(repo, `content/arc42/${ordner}/index.md`), `${ordner} fehlt`);
  const uebersicht = lies(repo, "content/arc42/index.md");
  assert.match(uebersicht, /^\| Kap\. \| Kapitel \| Seiten \| Belegeinheiten \| Stand \| Lücke \|$/m);
  assert.equal(zeile(repo, 1)[0], "1");
  assert.match(zeile(repo, 1)[1], /\[Einführung und Ziele\]\(\/arc42\/01-einfuehrung-und-ziele\/index\.md\)/);
  assert.match(zeile(repo, 11)[1], /Risiken und technische Schulden/);
  for (let nr = 1; nr <= 12; nr++) assert.deepEqual(zeile(repo, nr).slice(2), ["0", "0", "leer", ""]);
  assert.deepEqual(pruefe(repo), []);
});

test("aufbereiten: ohne Ordner content/arc42 gibt es keinen Bereich", () => {
  const repo = neuesRepo();
  brainCliJson(repo, "aufbereiten");
  assert.equal(gibtEs(repo, "content/arc42"), false);
});

test("aufbereiten: Seite zu Kapitel 3 → Übersicht zählt Seiten und Belegeinheiten, Kapitel nicht leer", () => {
  const repo = repoMitBereich();
  schreibe(repo, { "content/arc42/03-kontextabgrenzung/nachbarn.md": arc42Seite("Nachbarn", 3, KONTEXT) });
  brainCliJson(repo, "aufbereiten");

  // Zwei Tabellenzeilen, eine mit Fußnote; das Mermaid-Diagramm zählt nicht.
  assert.deepEqual(zeile(repo, 3).slice(2), ["1", "1 von 2", "nicht leer", ""]);
  assert.deepEqual(zeile(repo, 2).slice(2), ["0", "0", "leer", ""]);
  assert.match(
    lies(repo, "content/arc42/03-kontextabgrenzung/index.md"),
    /\[Nachbarn\]\(\/arc42\/03-kontextabgrenzung\/nachbarn\.md\)/,
  );
  assert.deepEqual(pruefe(repo, "index-aktuell"), []);
});

test("aufbereiten: Unterseiten in Unterordnern eines Kapitels zählen mit", () => {
  const repo = repoMitBereich();
  schreibe(repo, {
    "content/arc42/09-architekturentscheidungen/adr-1.md": arc42Seite("ADR 1", 9, "Einleitung."),
    "content/arc42/09-architekturentscheidungen/sso/adr-2.md": arc42Seite("ADR 2", 9, "Einleitung."),
  });
  brainCliJson(repo, "aufbereiten");

  assert.deepEqual(zeile(repo, 9).slice(2), ["2", "0", "nicht leer", ""]);
});

test("pruefen: veraltete Übersicht wird gemeldet, aufbereiten behebt sie", () => {
  const repo = repoMitBereich();
  schreibe(repo, { "content/arc42/03-kontextabgrenzung/nachbarn.md": arc42Seite("Nachbarn", 3, "Einleitung.") });

  const alt = pruefe(repo, "index-aktuell");
  assert.ok(
    alt.some((b) => b.datei === "content/arc42/index.md"),
    JSON.stringify(alt),
  );

  brainCliJson(repo, "aufbereiten");
  assert.deepEqual(pruefe(repo, "index-aktuell"), []);
});

test("pruefen: fehlendes, falsches oder unzulässiges Kapitelfeld ist ein Befund", () => {
  const repo = repoMitBereich();
  schreibe(repo, {
    "content/arc42/03-kontextabgrenzung/ohne.md": arc42Seite("Ohne", undefined, "Einleitung."),
    "content/arc42/03-kontextabgrenzung/text.md": arc42Seite("Text", "drei", "Einleitung."),
    "content/arc42/03-kontextabgrenzung/dreizehn.md": arc42Seite("Dreizehn", 13, "Einleitung."),
    "content/arc42/03-kontextabgrenzung/gut.md": arc42Seite("Gut", 3, "Einleitung."),
  });
  brainCliJson(repo, "aufbereiten");

  const befunde = pruefe(repo, "arc42-kapitel");
  assert.deepEqual(befunde.map((b) => b.datei).sort(), [
    "content/arc42/03-kontextabgrenzung/dreizehn.md",
    "content/arc42/03-kontextabgrenzung/ohne.md",
    "content/arc42/03-kontextabgrenzung/text.md",
  ]);
  assert.match(befunde.find((b) => b.datei.endsWith("ohne.md"))!.meldung, /x-brain-kapitel/);
});

test("pruefen: Seite im falschen Kapitelordner oder außerhalb der Kapitelordner ist ein Befund", () => {
  const repo = repoMitBereich();
  schreibe(repo, {
    "content/arc42/05-bausteinsicht/falsch.md": arc42Seite("Falsch", 3, "Einleitung."),
    "content/arc42/lose.md": arc42Seite("Lose", 3, "Einleitung."),
    "content/arc42/05-bausteinsicht/richtig.md": arc42Seite("Richtig", 5, "Einleitung."),
  });
  brainCliJson(repo, "aufbereiten");

  const befunde = pruefe(repo, "arc42-kapitel");
  assert.deepEqual(befunde.map((b) => b.datei).sort(), [
    "content/arc42/05-bausteinsicht/falsch.md",
    "content/arc42/lose.md",
  ]);
  assert.match(befunde.find((b) => b.datei.endsWith("falsch.md"))!.meldung, /03-kontextabgrenzung/);
});

test("pruefen: arc42-Seite außerhalb des Bereichs und fremder Typ im Bereich sind Befunde", () => {
  const repo = repoMitBereich();
  schreibe(repo, {
    "content/komponenten/x.md": arc42Seite("X", 5, "Einleitung."),
    "content/arc42/05-bausteinsicht/y.md": arc42Seite("Y", 5, "Einleitung.").replace("type: arc42", "type: komponente"),
  });
  brainCliJson(repo, "aufbereiten");

  const dateien = pruefe(repo, "arc42-kapitel")
    .map((b) => b.datei)
    .sort();
  assert.deepEqual(dateien, ["content/arc42/05-bausteinsicht/y.md", "content/komponenten/x.md"]);
});

test("pruefen: arc42-Seiten brauchen Belege wie Fachseiten, Diagramme nicht", () => {
  const repo = repoMitBereich();
  schreibe(repo, {
    "content/arc42/03-kontextabgrenzung/nachbarn.md": arc42Seite(
      "Nachbarn",
      3,
      "Einleitung.\n\n## Nachbarn\n\n```mermaid\nflowchart LR\n  A --> B\n```\n",
    ),
    "content/arc42/05-bausteinsicht/aussage.md": arc42Seite(
      "Aussage",
      5,
      "Einleitung.\n\n## Baustein\n\nDas Modul tut etwas.\n",
    ),
  });
  brainCliJson(repo, "aufbereiten");

  const fehlt = pruefe(repo, "beleg-fehlt").map((b) => b.datei);
  assert.deepEqual(fehlt, ["content/arc42/05-bausteinsicht/aussage.md"]);
});

test("arc42 auf Abruf: frisch angelegtes Brain hat keinen Bereich, pruefen meldet nichts zu arc42", () => {
  const ziel = join(mkdtempSync(join(tmpdir(), "brain-ziel-")), "neu");
  assert.equal(brainCli(neuesRepo(), "anlegen", ziel).code, 0);

  assert.equal(gibtEs(ziel, "content/arc42"), false);
  brainCliJson(ziel, "aufbereiten");
  assert.deepEqual(pruefe(ziel), []);
  assert.equal(gibtEs(ziel, "content/arc42"), false, "aufbereiten legt den Bereich nicht an");
});

test("arc42 auf Abruf: erster Aufruf des Skills legt die zwölf Kapitelordner an, wiederholt ändert nichts", () => {
  const ziel = join(mkdtempSync(join(tmpdir(), "brain-ziel-")), "neu");
  assert.equal(brainCli(neuesRepo(), "anlegen", ziel).code, 0);

  const erst = brainCli(ziel, "skill", "brain-arc42");

  assert.equal(erst.code, 0, erst.stderr);
  assert.match(erst.stdout, /^---\nname: brain-arc42/, "Ausgabe bleibt die Anleitung");
  assert.deepEqual(readdirSync(join(ziel, "content/arc42")).sort(), KAPITEL);
  brainCliJson(ziel, "aufbereiten");
  assert.deepEqual(pruefe(ziel), []);
  for (let nr = 1; nr <= 12; nr++) assert.equal(zeile(ziel, nr)[4], "leer");
  schreibe(ziel, { "content/arc42/03-kontextabgrenzung/nachbarn.md": arc42Seite("Nachbarn", 3, "Einleitung.") });
  assert.equal(brainCli(ziel, "skill", "brain-arc42").code, 0);
  assert.ok(gibtEs(ziel, "content/arc42/03-kontextabgrenzung/nachbarn.md"), "vorhandene Seiten bleiben");
});

test("arc42 auf Abruf: andere Skills legen den Bereich nicht an, ohne Brain legt auch der arc42-Skill nichts an", () => {
  const ziel = join(mkdtempSync(join(tmpdir(), "brain-ziel-")), "neu");
  assert.equal(brainCli(neuesRepo(), "anlegen", ziel).code, 0);
  assert.equal(brainCli(ziel, "skill", "brain-query").code, 0);
  assert.equal(gibtEs(ziel, "content/arc42"), false);

  const ohneBrain = mkdtempSync(join(tmpdir(), "wiki-ohne-brain-"));
  assert.equal(brainCli(ohneBrain, "skill", "brain-arc42").code, 0);
  assert.deepEqual(readdirSync(ohneBrain), []);
});

test("arc42-Prüfung läuft nur, wenn der Bereich existiert: arc42-Seite ohne Bereich bleibt ohne Befund", () => {
  const repo = neuesRepo({ "content/seite.md": arc42Seite("Seite", 3, "Einleitung.") });
  brainCliJson(repo, "aufbereiten");
  assert.deepEqual(pruefe(repo, "arc42-kapitel"), []);

  schreibe(repo, { "content/arc42/.keep": "" });
  brainCliJson(repo, "aufbereiten");
  assert.equal(pruefe(repo, "arc42-kapitel").length, 1, "mit Bereich gilt die Regel");
});

test("arc42-kapitel meldet ein Deckungsurteil, das keine Angaben-Gruppe ist, und Lücken, die keine Liste sind", () => {
  const repo = neuesRepo({
    "content/arc42/01-einfuehrung-und-ziele/a.md": `---
type: arc42
title: Einführung
description: Kapitel 1
sources: []
x-brain-kapitel: 1
x-brain-deckung: text
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

Einleitung.
`,
    "content/arc42/02-randbedingungen/b.md": `---
type: arc42
title: Randbedingungen
description: Kapitel 2
sources: []
x-brain-kapitel: 2
x-brain-deckung:
  stand: dünn
  luecken: eine Lücke
  at: 2026-01-01T00:00:00Z
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

Randbedingungen.
`,
  });
  brainCli(repo, "aufbereiten");

  const meldungen = (JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[])
    .filter((b) => b.regel === "arc42-kapitel")
    .map((b) => b.meldung);

  assert.ok(meldungen.includes("x-brain-deckung muss stand, luecken und at enthalten"), JSON.stringify(meldungen));
  assert.ok(meldungen.includes("x-brain-deckung.luecken muss eine Liste von Texten sein"), JSON.stringify(meldungen));
});
