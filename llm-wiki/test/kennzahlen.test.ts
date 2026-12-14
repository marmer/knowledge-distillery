import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

type Kennzahlen = {
  quellen: number;
  seiten: number;
  marken: { widerspruch: number; unbelegt: number };
  navigation: { groessterIndex: string; eintraege: number; grenze: number; sucheNoetig: boolean };
};

function seite(title: string, rumpf = "Text."): string {
  return `---
type: komponente
title: ${title}
description: Beschreibung von ${title}
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${rumpf}
`;
}

test("kennzahlen → Quellen, Inhaltsseiten, Marken je Art und größter Index als JSON", () => {
  const repo = neuesRepo({
    "raw/notiz.md": "# Notiz\n\nText.\n",
    "content/komponenten/a.md": seite(
      "A",
      "Text.\n\n> [!widerspruch] Widerspruch: Anzahl\n> Eins gegen zwei.\n\n> [!unbelegt] Nicht belegt: Termin\n> Bald. Grund: keine Stelle.\n",
    ),
    "content/komponenten/b.md": seite("B"),
    "content/personen/c.md": seite("C"),
  });
  brainCliJson(repo, "fassungen");
  brainCliJson(repo, "aufbereiten");

  const k = brainCliJson<Kennzahlen>(repo, "kennzahlen");

  assert.equal(k.quellen, 1);
  assert.equal(k.seiten, 4); // a, b, c und der Prüfkorb
  assert.deepEqual(k.marken, { widerspruch: 1, unbelegt: 1 });
  assert.equal(k.navigation.groessterIndex, "content/index.md"); // komponenten, personen, Prüfkorb
  assert.equal(k.navigation.eintraege, 3);
  assert.equal(k.navigation.sucheNoetig, false);
});

test("kennzahlen → 101 Seiten in einem Bereich werden gestuft: größter Index unter der Grenze, keine Suche nötig", () => {
  const dateien: Record<string, string> = {};
  for (let i = 0; i < 101; i++) dateien[`content/komponenten/k${i}.md`] = seite(`K${i}`);
  const repo = neuesRepo(dateien);

  const k = brainCliJson<Kennzahlen>(repo, "kennzahlen");

  assert.equal(k.navigation.grenze, 100);
  assert.ok(k.navigation.eintraege <= 100);
  assert.equal(k.navigation.sucheNoetig, false);
});

test("kennzahlen ohne Argumente; unbekannte Argumente → Exit-Code 2", () => {
  const r = brainCli(neuesRepo(), "kennzahlen", "x");
  assert.equal(r.code, 2);
});
