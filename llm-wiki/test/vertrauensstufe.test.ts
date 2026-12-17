import { test } from "node:test";
import assert from "node:assert/strict";
import { lies, neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";
import { mitStufenfeld, vertrauensstufe } from "../src/wiki/vertrauen.ts";
import { ladeSeite } from "../src/wiki/seiten.ts";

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

test("kennzahlen → Vertrauensstufen: eine Seite ohne Frontmatter zählt als ungeprüft", () => {
  const repo = neuesRepo({ "content/komponenten/ohne.md": "Nur Text.\n" });

  const k = brainCliJson<Kennzahlen>(repo, "kennzahlen");

  assert.deepEqual(k.vertrauensstufen, { ungeprueft: 1, maschinell: 0, menschlich: 0, gesamt: 1 });
});

test("kennzahlen → Vertrauensstufen: ein leerer Eintrag in verified zählt nicht, der übrige Eintrag entscheidet", () => {
  const repo = neuesRepo({
    "content/komponenten/a.md": seite("A", "verified:\n  -\n"),
    "content/komponenten/b.md": seite("B", "verified:\n  -\n  - by: human:ab\n    at: 2026-03-02T00:00:00Z\n"),
  });

  const k = brainCliJson<Kennzahlen>(repo, "kennzahlen");

  assert.deepEqual(k.vertrauensstufen, { ungeprueft: 1, maschinell: 0, menschlich: 1, gesamt: 2 });
});

test("aufbereiten sollte bei kaputtem Frontmatter kein Stufenfeld eintragen, bei gültigem schon", () => {
  const kaputt = "---\ntitle: [offen\n---\n\nText.\n";
  const repo = neuesRepo({
    "content/komponenten/kaputt.md": kaputt,
    "content/komponenten/gut.md": seite("Gut", ""),
  });

  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  assert.equal(lies(repo, "content/komponenten/kaputt.md"), kaputt);
  assert.match(lies(repo, "content/komponenten/gut.md"), /^vertrauensstufe: ungeprüft$/m);
});

test("vertrauensstufe: aktueller Eintrag ohne by zählt als maschinell, ohne abzubrechen", () => {
  assert.equal(
    vertrauensstufe({ generated: { at: "2026-03-01T00:00:00Z" }, verified: [{ at: "2026-03-02T00:00:00Z" }] }),
    "maschinell",
  );
});

test("mitStufenfeld: eingerückte Zeile im Frontmatter ist kein Abschluss, das Stufenfeld steht vor dem echten Abschluss", () => {
  const text = `---
type: fachbegriff
title: Begriff
description: |
  Zeile
  ---
  Weiter
generated:
  by: test/0
  at: 2026-03-01T00:00:00Z
---

Text.
`;
  const repo = neuesRepo({ "content/begriff.md": text });
  assert.equal(
    mitStufenfeld(ladeSeite(repo, "content/begriff.md")),
    text.replace("\n---\n\nText.", "\nvertrauensstufe: ungeprüft\n---\n\nText."),
  );
});

test("mitStufenfeld: Leerraum hinter der öffnenden Trennlinie ist ein Frontmatter", () => {
  const text =
    "--- \ntype: fachbegriff\ntitle: Begriff\ngenerated:\n  by: test/0\n  at: 2026-03-01T00:00:00Z\n---\n\nText.\n";
  const repo = neuesRepo({ "content/begriff.md": text });
  assert.equal(
    mitStufenfeld(ladeSeite(repo, "content/begriff.md")),
    text.replace("\n---\n\nText.", "\nvertrauensstufe: ungeprüft\n---\n\nText."),
  );
});
