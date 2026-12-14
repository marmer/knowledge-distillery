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

const ZWEI_FOLIEN = [{ titel: "Eins", texte: ["Text eins"], notizen: ["Notiz eins"] }, { texte: ["Text zwei"] }];

function auszugVon(ersetze: Record<string, string | null>) {
  const repo = neuesRepo({ "raw/v.pptx": pptx(ZWEI_FOLIEN, undefined, ersetze) });
  const r = brainCli(repo, "auszug", fassungVon(repo));
  return { r, text: r.code === 0 ? lies(repo, r.stdout.trim()) : "" };
}

test("auszug sollte bei fehlendem Teil einer Folie diese als leere Stelle behalten und die übrigen Folien lesen", () => {
  const { r, text } = auszugVon({ "ppt/slides/slide1.xml": null });

  assert.equal(r.code, 0, r.stderr);
  assert.match(text, /\[Stelle: Folie 1\]/);
  assert.match(text, /^Text zwei$/m);
  assert.doesNotMatch(text, /Text eins/);
});

test("auszug sollte bei fehlender Notizfolie die Folie ohne Notizen und ohne Fehler liefern", () => {
  const { r, text } = auszugVon({ "ppt/notesSlides/notesSlide1.xml": null });

  assert.equal(r.code, 0, r.stderr);
  assert.match(text, /^Text eins$/m);
  assert.doesNotMatch(text, /Notizen/);
});

test("auszug sollte bei fehlender Beziehungsdatei der Präsentation den Befund „leerer Auszug“ liefern statt abzustürzen", () => {
  const { r } = auszugVon({ "ppt/_rels/presentation.xml.rels": null });

  assert.equal(r.code, 4);
  assert.match(r.stderr, /keinen Text außer Überschriften/);
});

test("auszug sollte bei fehlender presentation.xml einen klaren Befund (Exit 3) liefern", () => {
  const { r } = auszugVon({ "ppt/presentation.xml": null });

  assert.equal(r.code, 3);
  assert.match(r.stderr, /PowerPoint-Datei nicht lesbar \(ppt\/presentation\.xml fehlt\)/);
});

test("auszug sollte bei leerer presentation.xml einen klaren Befund (Exit 3) liefern statt abzustürzen", () => {
  const { r } = auszugVon({ "ppt/presentation.xml": "" });

  assert.equal(r.code, 3);
  assert.match(r.stderr, /PowerPoint-Datei nicht lesbar \(ppt\/presentation\.xml/);
});

test("auszug sollte bei Text statt XML in presentation.xml einen klaren Befund (Exit 3) liefern", () => {
  const { r } = auszugVon({ "ppt/presentation.xml": "kein xml" });

  assert.equal(r.code, 3);
  assert.match(r.stderr, /PowerPoint-Datei nicht lesbar \(ppt\/presentation\.xml/);
});

test("auszug sollte bei fehlerhaftem XML in einer Folie einen klaren Befund (Exit 3) mit Teilname liefern", () => {
  const { r } = auszugVon({ "ppt/slides/slide2.xml": "<p:sld><p:cSld></p:sld>" });

  assert.equal(r.code, 3);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /PowerPoint-Datei nicht lesbar \(ppt\/slides\/slide2\.xml/);
});

test("auszug sollte bei wohlgeformter Folie ohne Inhalt eine leere Stelle liefern", () => {
  const { r, text } = auszugVon({
    "ppt/slides/slide1.xml": `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>`,
  });

  assert.equal(r.code, 0, r.stderr);
  assert.match(text, /\[Stelle: Folie 1\]/);
  assert.match(text, /^Text zwei$/m);
});
