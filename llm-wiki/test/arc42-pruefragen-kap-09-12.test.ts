// arc42-Prüffragen Kapitel 9–12 (#332): Form, Prüffragen, Darstellung je Kapitel; Ziel-Seite passt an.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCliJson } from "./hilfen.ts";

type Eintrag = {
  kapitel: number;
  zweck: string;
  standardform: string;
  darstellung: string;
  pruefFragen: string[];
  abweichung: string;
};

const ZIEL = `---
type: ziel
title: Ziel
description: Ziel
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
x-brain-ziel-stand: 1
---

## Ziel

Text.

## arc42-Prüffragen

### Kapitel 11

- Ist das Risiko mit einer Frist versehen?

### Kapitel 12 (überschreiben)

- Nur diese Frage?
`;

function eintrag(kapitel: number, repo = neuesRepo()): Eintrag {
  const e = brainCliJson<Eintrag[]>(repo, "arc42-pruefragen", String(kapitel))[0];
  assert.ok(e);
  return e;
}

for (const nr of [9, 10, 11, 12]) {
  test(`Kapitel ${nr}: Zweck, Standardform, Prüffragen und Darstellung gefüllt`, () => {
    const e = eintrag(nr);
    assert.ok(e.zweck && e.standardform && e.darstellung);
    assert.ok(e.pruefFragen.length >= 3);
    assert.equal(e.abweichung, "keine");
  });
}

test("Kapitel 9: eine Seite je Entscheidung, mit Alternativen", () => {
  const e = eintrag(9);
  assert.match(e.standardform, /je Entscheidung eine Seite/i);
  assert.match(e.pruefFragen.join(" "), /Alternativ/);
});

test("Kapitel 10 nimmt Qualitätsanforderungen aus Workshops auf, Tabelle mit fester Kennung", () => {
  const e = eintrag(10);
  assert.match(e.zweck + e.standardform, /Workshop/);
  assert.match(e.standardform, /Kennung/);
});

for (const nr of [11, 12]) {
  test(`Kapitel ${nr}: Tabelle mit fester Kennung je Zeile`, () => {
    const e = eintrag(nr);
    assert.match(e.standardform, /Tabelle/);
    assert.match(e.standardform, /Kennung/);
  });
}

test("Ziel-Seite ergänzt Kapitel 11 und überschreibt Kapitel 12", () => {
  const repo = neuesRepo({ "content/ziel.md": ZIEL });
  const standard = eintrag(11).pruefFragen.length;
  const k11 = eintrag(11, repo);
  assert.equal(k11.abweichung, "ergaenzt");
  assert.equal(k11.pruefFragen.length, standard + 1);
  const k12 = eintrag(12, repo);
  assert.equal(k12.abweichung, "ueberschrieben");
  assert.deepEqual(k12.pruefFragen, ["Nur diese Frage?"]);
});
