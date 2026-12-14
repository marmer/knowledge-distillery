// ./brain hinweise: Funde für den Lint-Lauf, die kein Fehler sind (Exit-Code immer 0).
// verwaist = eine Seite, auf die keine andere Inhaltsseite verweist (Indizes, Log, Prüfkorb und Retro zählen nicht).
// antwort-veraltet = eine Antwortseite, deren Grundlage nach ihr neu erzeugt wurde.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli } from "./hilfen.ts";

type Hinweis = { regel: string; datei: string; meldung: string };

function seite(type: string, koerper = "Text.\n", at = "2026-01-01T00:00:00Z"): string {
  return `---
type: ${type}
title: Seite
description: Eine Seite
sources: []
generated:
  by: test/0
  at: ${at}
---

${koerper}`;
}

function hinweise(dateien: Record<string, string>): Hinweis[] {
  const repo = neuesRepo(dateien);
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const r = brainCli(repo, "hinweise");
  assert.equal(r.code, 0, r.stderr);
  return JSON.parse(r.stdout) as Hinweis[];
}

test("Seite ohne eingehenden Verweis von einer anderen Inhaltsseite → Hinweis verwaist", () => {
  const liste = hinweise({
    "content/komponenten/a.md": seite("komponente", "Siehe [B](/komponenten/b.md).\n"),
    "content/komponenten/b.md": seite("komponente", "Siehe [A](./a.md) und [mich](/komponenten/b.md).\n"),
    "content/komponenten/c.md": seite("komponente", "Siehe [A](a).\n"),
  });

  assert.deepEqual(
    liste.map((h) => [h.regel, h.datei]),
    [["verwaist", "content/komponenten/c.md"]],
  );
});

test("Antwortseite älter als eine verlinkte Seite → Hinweis antwort-veraltet; jüngere Antwort → keiner", () => {
  const dateien = (antwortAm: string) => ({
    "content/komponenten/a.md": seite("komponente", "Siehe [Antwort](/antworten/f.md).\n", "2026-03-01T00:00:00Z"),
    "content/antworten/f.md": seite("antwort", "## Grundlage\n\n- [A](/komponenten/a.md)\n", antwortAm),
  });

  const liste = hinweise(dateien("2026-02-01T00:00:00Z"));
  assert.deepEqual(
    liste.map((h) => [h.regel, h.datei]),
    [["antwort-veraltet", "content/antworten/f.md"]],
  );
  assert.match(liste[0].meldung, /komponenten\/a\.md/);

  assert.deepEqual(hinweise(dateien("2026-03-02T00:00:00Z")), []);
});

function mitStand(text: string, stand?: number | string): string {
  return stand === undefined ? text : text.replace("x-brain-x: 0\n", `x-brain-ziel-stand: ${stand}\n`);
}

function quellenseite(stand?: number | string): string {
  return mitStand(seite("quelle").replace("---\n\n", "x-brain-x: 0\n---\n\n"), stand);
}

test("Quellenseite ohne Vermerk oder mit älterem Ziel-Stand → Hinweis ziel-stand-veraltet; aktueller Stand → keiner", () => {
  const liste = hinweise({
    "content/ziel.md": mitStand(seite("ziel").replace("---\n\n", "x-brain-x: 0\n---\n\n"), 3),
    "content/quellen/a.md": quellenseite(3),
    "content/quellen/b.md": quellenseite(2),
    "content/quellen/c.md": quellenseite(),
    "content/komponenten/k.md": seite(
      "komponente",
      "Aus [A](/quellen/a.md), [B](/quellen/b.md), [C](/quellen/c.md).\n",
    ),
  });

  assert.deepEqual(
    liste.map((h) => [h.regel, h.datei]),
    [
      ["verwaist", "content/komponenten/k.md"],
      ["ziel-stand-veraltet", "content/quellen/b.md"],
      ["ziel-stand-veraltet", "content/quellen/c.md"],
    ],
  );
  assert.match(liste[1].meldung, /2.*3/);
  assert.match(liste[2].meldung, /ohne Vermerk/);
});

test("Ziel-Seite ohne Stand → Hinweis auf der Ziel-Seite; ohne Ziel-Seite → kein Ziel-Stand-Hinweis", () => {
  const quellen = {
    "content/quellen/a.md": quellenseite(1),
    "content/komponenten/k.md": seite("komponente", "Aus [A](/quellen/a.md).\n"),
  };
  const regeln = (liste: Hinweis[]) => liste.filter((h) => h.regel === "ziel-stand-veraltet").map((h) => h.datei);

  assert.deepEqual(regeln(hinweise({ ...quellen, "content/ziel.md": seite("ziel") })), ["content/ziel.md"]);
  assert.deepEqual(regeln(hinweise(quellen)), []);
});

test("Verweise aus Index, Log, Prüfkorb und Retro zählen nicht; Ziel, Prüfkorb, Retro und Antworten sind nie verwaist", () => {
  const liste = hinweise({
    "content/log.md": "---\ntitle: Log\ndescription: Log\n---\n\n- [A](/komponenten/a.md)\n",
    "content/retro/r.md": seite("retro", "Siehe [A](/komponenten/a.md).\n"),
    "content/ziel.md": mitStand(seite("ziel").replace("---\n\n", "x-brain-x: 0\n---\n\n"), 1),
    "content/antworten/f.md": seite("antwort"),
    "content/komponenten/a.md": seite("komponente"),
  });

  assert.deepEqual(
    liste.map((h) => [h.regel, h.datei]),
    [["verwaist", "content/komponenten/a.md"]],
  );
});
