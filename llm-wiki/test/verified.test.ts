// Regel verified-veraltet: Eine Prüfung (verified) gilt nur für den Stand, den sie gesehen hat.
// Ist die Seite danach neu erzeugt worden (generated.at später), meldet pruefen den veralteten Eintrag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli } from "./hilfen.ts";
import { verifiedForm } from "../src/pruefen/regeln/verified-form.ts";
import { ladeSeite } from "../src/wiki/seiten.ts";

type Befund = { regel: string; datei: string; meldung: string };

function seite(verified: string): string {
  return `---
type: fachbegriff
title: Begriff
description: Ein Begriff
sources: []
generated:
  by: test/0
  at: 2026-03-01T10:00:00Z
${verified}---

Text.
`;
}

function befunde(verified: string): Befund[] {
  const repo = neuesRepo({ "content/begriff.md": seite(verified) });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  return JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[];
}

test("verified vor dem letzten generated.at → ein Befund verified-veraltet", () => {
  const liste = befunde("verified:\n  - by: human:mm\n    at: 2026-02-01T00:00:00Z\n");

  assert.deepEqual(
    liste.map((b) => [b.regel, b.datei]),
    [["verified-veraltet", "content/begriff.md"]],
  );
  assert.match(liste[0].meldung, /human:mm/);
});

test("verified nach generated.at oder ohne verified → keine Befunde", () => {
  assert.deepEqual(befunde("verified:\n  - by: human:mm\n    at: 2026-03-02T00:00:00Z\n"), []);
  assert.deepEqual(befunde(""), []);
});

test("verified-Eintrag ohne human:<kürzel> oder ohne Zeitpunkt → je ein Befund verified-form", () => {
  const liste = befunde(
    "verified:\n  - by: mm\n    at: 2026-03-02T00:00:00Z\n  - by: human:mm\n  - by: claude-code/x\n    at: 2026-03-02T00:00:00Z\n",
  );

  assert.deepEqual(
    liste.map((b) => [b.regel, b.datei]),
    [
      ["verified-form", "content/begriff.md"],
      ["verified-form", "content/begriff.md"],
      ["verified-form", "content/begriff.md"],
    ],
  );
  assert.match(liste[0].meldung, /human:<kürzel>/);
});

test("verified ist keine Liste → ein Befund verified-form", () => {
  const liste = befunde("verified: human:mm\n");

  assert.deepEqual(
    liste.map((b) => b.regel),
    ["verified-form"],
  );
});

test("verified-form sollte das Kürzel nur mit Buchstaben, Ziffern und . _ - als gültig annehmen", () => {
  for (const by of ["human:ab1", "human:k.l-m_n"])
    assert.deepEqual(befunde(`verified:\n  - by: ${by}\n    at: 2026-03-02T00:00:00Z\n`), [], by);
  for (const by of ["xhuman:ab", "human:ab zusatz", "human:ab!"]) {
    const liste = befunde(`verified:\n  - by: ${by}\n    at: 2026-03-02T00:00:00Z\n`);
    assert.deepEqual(
      liste.map((b) => b.regel),
      ["verified-form"],
      by,
    );
  }
});

/** Befunde der Regel verified-form für eine Seite, direkt ohne CLI. */
function formBefunde(dateien: Record<string, string>, datei: string) {
  const wurzel = neuesRepo(dateien);
  return verifiedForm.pruefe({ wurzel, seiten: [ladeSeite(wurzel, datei)] });
}

test("verified-form: Inhaltsseite ohne Frontmatter bricht nicht ab und hat keinen Befund", () => {
  assert.deepEqual(formBefunde({ "content/ohne.md": "Nur Text.\n" }, "content/ohne.md"), []);
});

test("verified-form: verified ohne Wert (null) ist wie fehlend und hat keinen Befund", () => {
  assert.deepEqual(formBefunde({ "content/a.md": seite("verified:\n") }, "content/a.md"), []);
});

test("verified-form: by als Liste statt Text ist ein Befund", async () => {
  const befunde = await formBefunde(
    { "content/a.md": seite("verified:\n  - by: [human:mv]\n    at: 2026-03-02T00:00:00Z\n") },
    "content/a.md",
  );
  assert.equal(befunde.length, 1);
  assert.equal(befunde[0].regel, "verified-form");
});

test("verified-form: Pflegeseiten (index.md) werden nicht geprüft", () => {
  assert.deepEqual(formBefunde({ "content/index.md": seite("verified: kaputt\n") }, "content/index.md"), []);
});
