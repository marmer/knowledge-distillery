// stale_after (OKF §5.5): pruefen meldet nicht lesbare Werte, hinweise nennt Seiten mit erreichtem Datum.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli } from "./hilfen.ts";

type Fund = { regel: string; datei: string; meldung: string };

function seite(zeile: string): string {
  return `---
type: fachbegriff
title: Begriff
description: Ein Begriff
sources: []
generated:
  by: test/0
  at: 2026-03-01T10:00:00Z
${zeile}---

Text.
`;
}

function lauf(befehl: "pruefen" | "hinweise", zeile: string): Fund[] {
  const repo = neuesRepo({ "content/begriff.md": seite(zeile) });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const r = brainCli(repo, befehl);
  if (befehl === "hinweise") assert.equal(r.code, 0, r.stderr);
  return JSON.parse(r.stdout) as Fund[];
}

const regeln = (liste: Fund[], name: string) => liste.filter((f) => f.regel === name);

test("pruefen: nicht lesbares stale_after → Befund stale-after-form; Datum, Datum mit Uhrzeit, leer, fehlend → keiner", () => {
  const schlecht = regeln(lauf("pruefen", 'stale_after: "bald"\n'), "stale-after-form");
  assert.deepEqual(
    schlecht.map((b) => b.datei),
    ["content/begriff.md"],
  );
  assert.match(schlecht[0].meldung, /bald/);
  for (const zeile of [
    "stale_after: 2099-01-01\n",
    "stale_after: 2099-01-01T12:00:00Z\n",
    'stale_after: "2099-01-01T12:00:00+02:00"\n',
    "stale_after:\n",
    'stale_after: ""\n',
    "",
  ])
    assert.deepEqual(regeln(lauf("pruefen", zeile), "stale-after-form"), [], zeile);
});

test("hinweise: stale_after in der Vergangenheit → Hinweis stale-after; Zukunft, leer, fehlend, nicht lesbar → keiner", () => {
  for (const zeile of ["stale_after: 2020-01-01\n", "stale_after: 2020-01-01T00:00:00Z\n"]) {
    const liste = regeln(lauf("hinweise", zeile), "stale-after");
    assert.deepEqual(
      liste.map((h) => h.datei),
      ["content/begriff.md"],
      zeile,
    );
    assert.match(liste[0].meldung, /neu prüfen/);
  }
  for (const zeile of ["stale_after: 2099-01-01\n", "stale_after:\n", "", 'stale_after: "bald"\n'])
    assert.deepEqual(regeln(lauf("hinweise", zeile), "stale-after"), [], zeile);
});
