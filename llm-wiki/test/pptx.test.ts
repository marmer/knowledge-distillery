import { test } from "node:test";
import assert from "node:assert/strict";
import { pptx } from "./pptx.ts";
import { lies, neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

function fassungVon(repo: string): string {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  return e.fassung;
}

test("auszug einer PowerPoint-Fassung (pptx) → eine Stelle je Folie in Anzeigereihenfolge, Titel in der Marke, Notizen dabei", () => {
  const repo = neuesRepo({
    "raw/vortrag.pptx": pptx(
      [
        {
          titel: "Ist-Stand",
          texte: ["Betrieb seit 2009", "Oracle Forms & PL/SQL"],
          notizen: ["Nach Lizenzkosten fragen."],
        },
        { texte: ["Folie ohne Titel"] },
        { titel: "Agenda", texte: ["Begrüßung", "Ziele"] },
      ],
      [2, 0, 1],
    ),
  });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.match(text, /adapter=pptx/);
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Folie 1 – Agenda]",
    "[Stelle: Folie 2 – Ist-Stand]",
    "[Stelle: Folie 3]",
  ]);
  const folie2 = text.slice(text.indexOf("[Stelle: Folie 2"), text.indexOf("[Stelle: Folie 3"));
  assert.match(folie2, /^Betrieb seit 2009$/m);
  assert.match(folie2, /^Oracle Forms & PL\/SQL$/m);
  assert.match(folie2, /^Notizen:\n+Nach Lizenzkosten fragen\.$/m);
  // Titel steht nur in der Marke, die Foliennummer der Notizfolie gar nicht
  assert.doesNotMatch(folie2, /^Ist-Stand$/m);
  assert.doesNotMatch(folie2, /^2$/m);
  // Fußzeile, Foliennummer und Datum der Folienvorlage sind kein Inhalt
  assert.doesNotMatch(text, /Fußzeile Projekt|01\.01\.2026/);
  assert.match(text.slice(text.indexOf("[Stelle: Folie 3")), /^Folie ohne Titel$/m);
  assert.doesNotMatch(text.slice(text.indexOf("[Stelle: Folie 3")), /Notizen/);
});

test("auszug für altes PowerPoint-Format (ppt) → klarer Befund mit Hinweis auf pptx", () => {
  const repo = neuesRepo({ "raw/alt.ppt": "\xd0\xcf\x11\xe0 binär" });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 3);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /Kein Adapter für Dateityp \.ppt\b/);
  assert.match(r.stderr, /als \.pptx speichern/);
});

test("auszug einer beschädigten pptx → klarer Befund statt Absturz", () => {
  const repo = neuesRepo({ "raw/kaputt.pptx": "kein zip" });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /PowerPoint-Datei nicht lesbar/);
  assert.doesNotMatch(r.stderr, /at .*\.ts:\d+/);
});
