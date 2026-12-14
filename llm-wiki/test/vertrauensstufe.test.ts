import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCliJson } from "./hilfen.ts";

type Kennzahlen = { vertrauensstufen: { ungeprueft: number; maschinell: number; menschlich: number; gesamt: number } };

function seite(title: string, verified: string, art = "komponente"): string {
  return `---
type: ${art}
title: ${title}
description: Beschreibung von ${title}
sources: []
generated:
  by: test/0
  at: 2026-03-01T00:00:00Z
${verified}---

Text.
`;
}

const eintrag = (by: string, at: string) => `verified:\n  - by: ${by}\n    at: ${at}\n`;

test("kennzahlen → Vertrauensstufen: ohne und mit veraltetem Eintrag ungeprüft", () => {
  const repo = neuesRepo({
    "content/komponenten/a.md": seite("A", ""),
    "content/komponenten/b.md": seite("B", eintrag("human:ab", "2026-02-01T00:00:00Z")),
  });
  const k = brainCliJson<Kennzahlen>(repo, "kennzahlen");
  assert.deepEqual(k.vertrauensstufen, { ungeprueft: 2, maschinell: 0, menschlich: 0, gesamt: 2 });
});

test("kennzahlen → Vertrauensstufen: process und team maschinell, human von Menschen, Eintrag genau zu generated.at aktuell", () => {
  const repo = neuesRepo({
    "content/komponenten/a.md": seite("A", eintrag("process:ci", "2026-03-02T00:00:00Z")),
    "content/komponenten/b.md": seite("B", eintrag("team:kern", "2026-03-01T00:00:00Z")),
    "content/komponenten/c.md": seite("C", eintrag("human:ab", "2026-03-01T00:00:00Z")),
    "content/komponenten/d.md": seite(
      "D",
      "verified:\n  - by: process:ci\n    at: 2026-03-05T00:00:00Z\n  - by: human:xy\n    at: 2026-03-06T00:00:00Z\n",
    ),
  });
  const k = brainCliJson<Kennzahlen>(repo, "kennzahlen");
  assert.deepEqual(k.vertrauensstufen, { ungeprueft: 0, maschinell: 2, menschlich: 2, gesamt: 4 });
});

test("kennzahlen → Vertrauensstufen: Index, Log, Prüfkorb und Retro zählen nicht", () => {
  const repo = neuesRepo({
    "content/index.md": "# Index\n",
    "content/log.md": "# Log\n",
    "content/pruefkorb.md": seite("Prüfkorb", "", "pruefkorb"),
    "content/retro/r.md": seite("Retro", "", "retro"),
    "content/komponenten/a.md": seite("A", ""),
  });
  const k = brainCliJson<Kennzahlen>(repo, "kennzahlen");
  assert.equal(k.vertrauensstufen.gesamt, 1);
});
