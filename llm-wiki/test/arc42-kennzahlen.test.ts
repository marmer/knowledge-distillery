// Kennzahlen zur arc42-Deckung (#336): je Kapitel und gesamt, aus den Urteilen der Kapitel.
// Einzige Nahtstelle ist ./brain kennzahlen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCliJson } from "./hilfen.ts";

type Kapitel = { nr: number; titel: string; stand: string; seiten: number; luecken: string[]; veraltet: boolean };
type Kennzahlen = {
  arc42?: {
    kapitel: Kapitel[];
    gesamt: {
      kapitel: number;
      belegt: number;
      duenn: number;
      leer: number;
      nichtBeurteilt: number;
      veraltet: number;
      anteilBelegt: number;
    };
  };
};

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

test("kennzahlen → Deckung je Kapitel und gesamt", () => {
  const repo = neuesRepo({
    "content/arc42/.gitkeep": "",
    "content/arc42/03-kontextabgrenzung/a.md": seite(
      "A",
      3,
      "2026-01-01T00:00:00Z",
      urteil("dünn", "2026-02-01T00:00:00Z", ["Gamma fehlt"]),
    ),
    "content/arc42/05-bausteinsicht/b.md": seite(
      "B",
      5,
      "2026-01-01T00:00:00Z",
      urteil("belegt", "2026-02-01T00:00:00Z"),
    ),
    "content/arc42/06-laufzeitsicht/c.md": seite(
      "C",
      6,
      "2026-03-01T00:00:00Z",
      urteil("belegt", "2026-02-01T00:00:00Z"),
    ),
    "content/arc42/07-verteilungssicht/d.md": seite("D", 7, "2026-01-01T00:00:00Z"),
  });
  brainCliJson(repo, "aufbereiten");

  const a = brainCliJson<Kennzahlen>(repo, "kennzahlen").arc42;

  assert.ok(a);
  assert.equal(a.kapitel.length, 12);
  assert.deepEqual(a.kapitel[2], {
    nr: 3,
    titel: "Kontextabgrenzung",
    stand: "dünn",
    seiten: 1,
    luecken: ["Gamma fehlt"],
    veraltet: false,
  });
  assert.equal(a.kapitel[4].stand, "belegt");
  assert.equal(a.kapitel[5].veraltet, true);
  assert.equal(a.kapitel[6].stand, "nicht beurteilt");
  assert.equal(a.kapitel[0].stand, "leer");
  assert.equal(a.kapitel[0].seiten, 0);
  assert.deepEqual(a.gesamt, {
    kapitel: 12,
    belegt: 2,
    duenn: 1,
    leer: 8,
    nichtBeurteilt: 1,
    veraltet: 1,
    anteilBelegt: 0.17,
  });
});

test("kennzahlen → ohne Bereich arc42 kein Abschnitt arc42", () => {
  const k = brainCliJson<Kennzahlen>(neuesRepo(), "kennzahlen");
  assert.equal(k.arc42, undefined);
});
