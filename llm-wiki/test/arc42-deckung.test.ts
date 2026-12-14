// arc42-Deckungsurteil (#333): Urteil im Frontmatter einer Kapitelseite, Übersicht daraus abgeleitet,
// veraltetes Urteil als Hinweis. Einzige Nahtstelle ist ./brain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lies, neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

type Befund = { regel: string; datei: string; meldung: string };

/** arc42-Seite mit optionalem Urteil; `erzeugt` ist generated.at. */
function seite(titel: string, kapitel: number, erzeugt: string, urteil = ""): string {
  return `---
type: arc42
title: ${titel}
description: Beschreibung von ${titel}
sources: []
x-brain-kapitel: ${kapitel}
${urteil}generated:
  by: test/0
  at: ${erzeugt}
---

Einleitung.
`;
}

function urteil(stand: string, at: string, luecken: string[] = []): string {
  const liste = luecken.length ? `\n${luecken.map((l) => `    - ${l}`).join("\n")}` : " []";
  return `x-brain-deckung:\n  stand: ${stand}\n  luecken:${liste}\n  at: ${at}\n`;
}

function repoMit(dateien: Record<string, string>): string {
  const repo = neuesRepo({ "content/arc42/.gitkeep": "", ...dateien });
  brainCliJson(repo, "aufbereiten");
  return repo;
}

function stand(repo: string, nr: number): string {
  const z = lies(repo, "content/arc42/index.md")
    .split("\n")
    .find((l) => l.startsWith(`| ${nr} |`));
  assert.ok(z, `Zeile für Kapitel ${nr} fehlt`);
  return z.split("|").slice(1, -1)[4].trim();
}

function luecke(repo: string, nr: number): string {
  const z = lies(repo, "content/arc42/index.md")
    .split("\n")
    .find((l) => l.startsWith(`| ${nr} |`));
  assert.ok(z, `Zeile für Kapitel ${nr} fehlt`);
  return z.split("|").slice(1, -1)[5].trim();
}

function hinweise(repo: string): Befund[] {
  const r = brainCli(repo, "hinweise");
  assert.equal(r.code, 0, r.stderr);
  return (JSON.parse(r.stdout) as Befund[]).filter((h) => h.regel === "deckung-veraltet");
}

test("Übersicht: Urteil im Kapitel bestimmt den Stand, Lücken werden gezählt", () => {
  const repo = repoMit({
    "content/arc42/03-kontextabgrenzung/nachbarn.md": seite(
      "Nachbarn",
      3,
      "2026-01-01T00:00:00Z",
      urteil("dünn", "2026-02-01T00:00:00Z", ["Gamma fehlt", "Schnittstellen offen"]),
    ),
    "content/arc42/05-bausteinsicht/module.md": seite(
      "Module",
      5,
      "2026-01-01T00:00:00Z",
      urteil("belegt", "2026-02-01T00:00:00Z"),
    ),
  });

  assert.equal(stand(repo, 3), "dünn (2 Lücken)");
  assert.equal(stand(repo, 5), "belegt");
  assert.equal(luecke(repo, 3), "Gamma fehlt; Schnittstellen offen");
  assert.equal(luecke(repo, 5), "");
  assert.deepEqual(hinweise(repo), []);
});

test("Übersicht: Kapitel ohne Seiten ist leer, Kapitel mit Seiten ohne Urteil bleibt nicht leer", () => {
  const repo = repoMit({
    "content/arc42/05-bausteinsicht/module.md": seite("Module", 5, "2026-01-01T00:00:00Z"),
  });

  assert.equal(stand(repo, 2), "leer");
  assert.equal(stand(repo, 5), "nicht leer");
  assert.deepEqual(hinweise(repo), []);
});

test("Übersicht: Urteil einer Seite in einem Unterordner gilt für das Kapitel", () => {
  const repo = repoMit({
    "content/arc42/09-architekturentscheidungen/sso/adr.md": seite(
      "ADR",
      9,
      "2026-01-01T00:00:00Z",
      urteil("leer", "2026-02-01T00:00:00Z", ["Entscheidungen fehlen"]),
    ),
  });

  assert.equal(stand(repo, 9), "leer (1 Lücke)");
});

test("hinweise: Seite jünger als das Urteil → deckung-veraltet, Übersicht markiert es, kein Befund", () => {
  const repo = repoMit({
    "content/arc42/03-kontextabgrenzung/nachbarn.md": seite(
      "Nachbarn",
      3,
      "2026-01-01T00:00:00Z",
      urteil("belegt", "2026-02-01T00:00:00Z"),
    ),
    "content/arc42/03-kontextabgrenzung/neu.md": seite("Neu", 3, "2026-03-01T00:00:00Z"),
  });

  const liste = hinweise(repo);
  assert.equal(liste.length, 1);
  assert.equal(liste[0].datei, "content/arc42/03-kontextabgrenzung/nachbarn.md");
  assert.match(liste[0].meldung, /neu\.md/);
  assert.equal(stand(repo, 3), "belegt (veraltet)");
  assert.deepEqual(JSON.parse(brainCli(repo, "pruefen").stdout), []);
});

test("hinweise: Urteil, das nicht vor den Seiten des Kapitels entstand, ist aktuell", () => {
  const repo = repoMit({
    "content/arc42/03-kontextabgrenzung/a.md": seite("A", 3, "2026-01-01T00:00:00Z"),
    "content/arc42/03-kontextabgrenzung/b.md": seite(
      "B",
      3,
      "2026-01-02T00:00:00Z",
      urteil("dünn", "2026-01-02T00:00:00Z", ["x"]),
    ),
  });

  assert.deepEqual(hinweise(repo), []);
  assert.equal(stand(repo, 3), "dünn (1 Lücke)");
});

test("pruefen: unbekannter Stand oder fehlendes Datum im Urteil ist ein Befund", () => {
  const repo = repoMit({
    "content/arc42/03-kontextabgrenzung/a.md": seite(
      "A",
      3,
      "2026-01-01T00:00:00Z",
      urteil("gut", "2026-02-01T00:00:00Z"),
    ),
    "content/arc42/05-bausteinsicht/b.md": seite(
      "B",
      5,
      "2026-01-01T00:00:00Z",
      "x-brain-deckung:\n  stand: belegt\n  luecken: []\n",
    ),
  });

  const befunde = (JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[]).filter((b) => b.regel === "arc42-kapitel");
  assert.deepEqual(befunde.map((b) => b.datei).sort(), [
    "content/arc42/03-kontextabgrenzung/a.md",
    "content/arc42/05-bausteinsicht/b.md",
  ]);
  assert.equal(stand(repo, 3), "nicht leer");
});
