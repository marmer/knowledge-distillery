import { test } from "node:test";
import assert from "node:assert/strict";
import { pptx } from "./pptx.ts";
import { adapterFuer } from "../src/auszug/adapter.ts";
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

const NS_FOLIE =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

/** Folienteil mit einer Textform, deren Absätze `absaetze` (XML) sind. */
function folieMit(absaetze: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?><p:sld ${NS_FOLIE}><p:cSld><p:spTree>` +
    `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Text"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/>` +
    `<p:txBody><a:bodyPr/>${absaetze}</p:txBody></p:sp>` +
    "</p:spTree></p:cSld></p:sld>"
  );
}

test("auszug sollte bei einer Folie mit Verweis ohne Beziehung diese überspringen und die übrigen ohne Lücke nummerieren", () => {
  const repo = neuesRepo({ "raw/v.pptx": pptx(ZWEI_FOLIEN, [0, 5, 1]) });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Folie 1 – Eins]", "[Stelle: Folie 2]"]);
  assert.match(text, /^Text zwei$/m);
});

test("auszug sollte den Titel einer Titelfolie (ctrTitle) in die Marke setzen", () => {
  const { r, text } = auszugVon({
    "ppt/slides/slide1.xml": folieMit("<a:p><a:r><a:t>Titelfolie</a:t></a:r></a:p>").replace(
      'name="Text"/><p:cNvSpPr/><p:nvPr/>',
      'name="Titel"/><p:cNvSpPr/><p:nvPr><p:ph type="ctrTitle"/></p:nvPr>',
    ),
  });

  assert.equal(r.code, 0, r.stderr);
  assert.match(text, /^\[Stelle: Folie 1 – Titelfolie\]$/m);
  assert.doesNotMatch(text, /^Titelfolie$/m);
});

test("auszug sollte leere Absätze einer Folie überspringen, ohne Leerzeilen zu liefern", () => {
  const { r, text } = auszugVon({
    "ppt/slides/slide2.xml": folieMit(
      "<a:p/><a:p><a:r><a:t>Text zwei</a:t></a:r></a:p><a:p><a:r><a:t>   </a:t></a:r></a:p>",
    ),
  });

  assert.equal(r.code, 0, r.stderr);
  assert.match(text, /\[Stelle: Folie 2\]\n\nText zwei\n/);
});

test("auszug sollte einen Zeilenumbruch im Absatz als Leerzeichen liefern", () => {
  const { r, text } = auszugVon({
    "ppt/slides/slide2.xml": folieMit("<a:p><a:r><a:t>Oracle</a:t></a:r><a:br/><a:r><a:t>Forms</a:t></a:r></a:p>"),
  });

  assert.equal(r.code, 0, r.stderr);
  assert.match(text, /^Oracle Forms$/m);
});

test("auszug sollte bei Beziehungen mit absolutem Ziel die Folien trotzdem lesen", () => {
  const { r, text } = auszugVon({
    "ppt/_rels/presentation.xml.rels":
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="/ppt/slides/slide1.xml"/>' +
      '<Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="/ppt/slides/slide2.xml"/>' +
      "</Relationships>",
  });

  assert.equal(r.code, 0, r.stderr);
  assert.match(text, /^Text eins$/m);
  assert.match(text, /^Text zwei$/m);
});

test("auszug sollte bei einer Präsentation ohne Folien den Befund „leerer Auszug“ liefern", () => {
  const repo = neuesRepo({ "raw/leer.pptx": pptx([]) });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 4);
  assert.match(r.stderr, /keinen Text außer Überschriften/);
});

const pptxAdapter = adapterFuer(".pptx")!;
const fassungPptx = { datei: "raw/vortrag.pptx", transkriptionsDatei: "", transkription: null, excelZeilen: 50 };
function ganzeFolie(formen: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><p:sld ${NS_FOLIE}><p:cSld><p:spTree>${formen}</p:spTree></p:cSld></p:sld>`;
}

test("pptx-Adapter sollte Text in einer Tabelle als Zeilen in Dokumentreihenfolge übernehmen", async () => {
  const tabelle =
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Tabelle 4"/><p:cNvGraphicFramePr/><p:nvPr/>` +
    `</p:nvGraphicFramePr><p:xfrm/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">` +
    `<a:tbl><a:tblGrid/><a:tr h="1"><a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>System</a:t></a:r></a:p></a:txBody></a:tc>` +
    `<a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>Betrieb seit 2009</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl>` +
    `</a:graphicData></a:graphic></p:graphicFrame>`;
  const datei = pptx([{ texte: ["Vor der Tabelle"] }], undefined, {
    "ppt/slides/slide1.xml": ganzeFolie(tabelle),
  });

  const text = await pptxAdapter.auszug(datei, fassungPptx);

  assert.match(text, /^System$/m);
  assert.match(text, /^Betrieb seit 2009$/m);
  assert.equal(text.indexOf("System") < text.indexOf("Betrieb seit 2009"), true);
});

test("pptx-Adapter sollte einen Platzhalter ohne Typ als Textkörper werten, nicht als Folientitel", async () => {
  const inhalt =
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Inhalt"/><p:cNvSpPr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr>` +
    `<p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>Ziele des Projekts</a:t></a:r></a:p></p:txBody></p:sp>`;
  const datei = pptx([{ texte: [] }], undefined, { "ppt/slides/slide1.xml": ganzeFolie(inhalt) });

  const text = await pptxAdapter.auszug(datei, fassungPptx);

  assert.equal(text, "[Stelle: Folie 1]\n\nZiele des Projekts\n");
});

test("pptx-Adapter sollte Sprecher-Notizen nach dem Folientext ausgeben und eine Folie mit viel Text trotz Bild nicht als bildlastig melden", async () => {
  const datei = pptx([
    {
      titel: "Ist",
      texte: [
        "Betrieb seit 2009 mit einem ausführlichen Absatz, der die Schwelle für Bildfolien deutlich überschreitet.",
      ],
      notizen: ["Lizenzkosten nachfragen."],
      bild: true,
    },
  ]);

  const text = await pptxAdapter.auszug(datei, fassungPptx);
  const bildlastig = await pptxAdapter.bildlastig?.(datei);

  assert.match(text, /^Betrieb seit 2009 mit einem ausführlichen Absatz/m);
  assert.match(text, /^Notizen:$/m);
  assert.match(text, /^Lizenzkosten nachfragen\.$/m);
  assert.deepEqual(bildlastig, []);
});

test("pptx-Adapter sollte eine Bildfolie mit wenig Text als bildlastig melden", async () => {
  const datei = pptx([
    { titel: "Architektur", bild: true },
    {
      titel: "Text",
      texte: ["Ein Absatz mit genug Text, damit die Folie nicht als bildlastig gilt, weil sie selbst erzählt."],
    },
  ]);

  const bildlastig = await pptxAdapter.bildlastig?.(datei);

  assert.deepEqual(bildlastig, [1]);
});
