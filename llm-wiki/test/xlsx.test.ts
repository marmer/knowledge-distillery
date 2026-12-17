// xlsx-Adapter (src/auszug/adapter/xlsx.ts) über seine Schnittstelle, mit synthetischen Arbeitsmappen:
// Zellenarten, Datumsformate, defekte Teile. Die Testhilfe ./xlsx.ts baut nur Text und Zahlen; hier
// werden Stile und Zellarten direkt als XML geschrieben.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Abbruch } from "../src/abbruch.ts";
import { adapterFuer } from "../src/auszug/adapter.ts";
import { zip } from "./docx.ts";

const HAUPT = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const xlsx = adapterFuer(".xlsx")!;

const fassung = { datei: "raw/x.xlsx", transkriptionsDatei: "", transkription: null, excelZeilen: 50 };

function tabelle(zeilenXml: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${HAUPT}"><sheetData>${zeilenXml}</sheetData></worksheet>`;
}

function stile(zahlenformate: string, xfs: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="${HAUPT}">` +
    `<numFmts count="1">${zahlenformate}</numFmts>` +
    `<cellXfs count="2"><xf numFmtId="0"/>${xfs}</cellXfs></styleSheet>`
  );
}

/** Arbeitsmappe mit einem Blatt „Werte“, dessen Teile der Test vorgibt. */
function mappe(teile: {
  blatt?: string;
  stile?: string;
  ziel?: string;
  workbook?: string | null;
  rels?: string | null;
}): Buffer {
  const dateien: Record<string, string> = {
    "xl/workbook.xml":
      teile.workbook === null
        ? ""
        : (teile.workbook ??
          `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${HAUPT}" xmlns:r="${OFFICE}"><sheets>` +
            `<sheet name="Werte" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels":
      teile.rels === null
        ? ""
        : (teile.rels ??
          `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${RELS}">` +
            `<Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="${teile.ziel ?? "worksheets/sheet1.xml"}"/>` +
            `</Relationships>`),
    "xl/worksheets/sheet1.xml": teile.blatt ?? tabelle(""),
    "xl/sharedStrings.xml": `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="${HAUPT}"><si><t>Kopf</t></si></sst>`,
  };
  if (teile.stile !== undefined) dateien["xl/styles.xml"] = teile.stile;
  if (teile.workbook === null) delete dateien["xl/workbook.xml"];
  if (teile.rels === null) delete dateien["xl/_rels/workbook.xml.rels"];
  return zip(dateien);
}

async function auszug(inhalt: Buffer): Promise<string> {
  return await xlsx.auszug(inhalt, fassung);
}

test("xlsx-Adapter sollte bei einer Datei, die kein ZIP-Paket ist, mit Exit 3 und klarer Meldung abbrechen", async () => {
  const inhalt = Buffer.from("das ist keine Tabelle");

  const aufruf = auszug(inhalt);

  await assert.rejects(
    aufruf,
    (f: unknown) => f instanceof Abbruch && f.code === 3 && /Excel-Datei nicht lesbar/.test(f.message),
  );
});

test("xlsx-Adapter sollte bei fehlender Arbeitsmappe mit Exit 3 abbrechen statt zu raten", async () => {
  const inhalt = mappe({ workbook: null });

  const aufruf = auszug(inhalt);

  await assert.rejects(
    aufruf,
    (f: unknown) => f instanceof Abbruch && f.code === 3 && /xl\/workbook\.xml fehlt/.test(f.message),
  );
});

test("xlsx-Adapter sollte ein Blatt mit fehlender Verknüpfung als Marke ohne Tabelle liefern", async () => {
  const inhalt = mappe({ rels: null });

  const text = await auszug(inhalt);

  assert.equal(text, "[Stelle: Blatt Werte]\n");
});

test("xlsx-Adapter sollte Wahrheitswerte, Fehlerwerte und Formeltexte so ausgeben, wie sie in der Zelle stehen", async () => {
  const zeilen =
    `<row r="1"><c r="A1" t="inlineStr"><is><t>Ja</t></is></c><c r="B1" t="inlineStr"><is><t>Nein</t></is></c>` +
    `<c r="C1" t="inlineStr"><is><t>Fehler</t></is></c><c r="D1" t="inlineStr"><is><t>Formel</t></is></c></row>` +
    `<row r="2"><c r="A2" t="b"><v>1</v></c><c r="B2" t="b"><v>0</v></c>` +
    `<c r="C2" t="e"><v>#DIV/0!</v></c><c r="D2" t="str"><v>Text aus Formel</v></c></row>`;
  const inhalt = mappe({ blatt: tabelle(zeilen), stile: stile("", "") });

  const text = await auszug(inhalt);

  assert.match(text, /^\| WAHR \| FALSCH \| #DIV\/0! \| Text aus Formel \|$/m);
});

test("xlsx-Adapter sollte Datumsformate der Arbeitsmappe als TT.MM.JJJJ zeigen", async () => {
  const numFmt = '<numFmt numFmtId="164" formatCode="DD.MM.YYYY"/>';
  const inhalt = mappe({
    blatt: tabelle(`<row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" s="1"><v>45292</v></c></row>`),
    stile: stile(numFmt, '<xf numFmtId="164" applyNumberFormat="1"/>'),
  });

  const text = await auszug(inhalt);

  assert.match(text, /^\| 01\.01\.2024 \|$/m);
});

test("xlsx-Adapter sollte Uhrzeit- und Textformate nicht als Datum deuten", async () => {
  const numFmts =
    '<numFmt numFmtId="164" formatCode="hh:mm"/>' + '<numFmt numFmtId="165" formatCode="&quot;Tage &quot;0"/>';
  const inhalt = mappe({
    blatt: tabelle(
      `<row r="1"><c r="A1" t="s"><v>0</v></c></row>` +
        `<row r="2"><c r="A2" s="1"><v>0.5</v></c></row>` +
        `<row r="3"><c r="A3" s="2"><v>12</v></c></row>`,
    ),
    stile: stile(numFmts, '<xf numFmtId="164"/><xf numFmtId="165"/>'),
  });

  const text = await auszug(inhalt);

  assert.match(text, /^\| 0\.5 \|$/m);
  assert.match(text, /^\| 12 \|$/m);
});

test("xlsx-Adapter sollte ein Datumsformat ohne Stilteil der Arbeitsmappe nicht erfinden", async () => {
  const inhalt = mappe({
    blatt: tabelle(`<row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" s="1"><v>45292</v></c></row>`),
  });

  const text = await auszug(inhalt);

  assert.match(text, /^\| 45292 \|$/m);
});

test("xlsx-Adapter sollte Zeilen und Zellen ohne Positionsangabe in ihrer Reihenfolge einordnen", async () => {
  const zeilen =
    `<row><c t="s"><v>0</v></c><c t="inlineStr"><is><t>Zwei</t></is></c></row>` +
    `<row><c><v>1</v></c><c><v>2</v></c></row>`;
  const inhalt = mappe({ blatt: tabelle(zeilen) });

  const text = await auszug(inhalt);

  assert.match(text, /^\| Kopf \| Zwei \|$/m);
  assert.match(text, /^\| 1 \| 2 \|$/m);
});

test("xlsx-Adapter sollte absolute Zielpfade der Verknüpfung lesen", async () => {
  const inhalt = mappe({
    blatt: tabelle(`<row r="1"><c r="A1" t="s"><v>0</v></c></row>`),
    ziel: "/xl/worksheets/sheet1.xml",
  });

  const text = await auszug(inhalt);

  assert.match(text, /^\| Kopf \|$/m);
});

test("xlsx-Adapter sollte ein Blatt ohne Inhaltsdatei als Marke ohne Tabelle liefern, statt zu werfen", async () => {
  const inhalt = mappe({ ziel: "worksheets/fehlt.xml" });

  const text = await auszug(inhalt);

  assert.equal(text, "[Stelle: Blatt Werte]\n");
});

test("xlsx-Adapter sollte ein großes Blatt in Zeilenbereiche teilen, jeden mit der Kopfzeile und der Zeilennummer des Blatts", async () => {
  const zeilen = [`<row r="1"><c r="A1" t="inlineStr"><is><t>Posten</t></is></c></row>`];
  for (let nr = 2; nr <= 7; nr++) {
    zeilen.push(`<row r="${nr}"><c r="A${nr}" t="inlineStr"><is><t>Eintrag ${nr}</t></is></c></row>`);
  }
  const inhalt = mappe({ blatt: tabelle(zeilen.join("")) });

  const text = await xlsx.auszug(inhalt, { ...fassung, excelZeilen: 3 });

  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Blatt Werte, Zeilen 1–3]",
    "[Stelle: Blatt Werte, Zeilen 4–6]",
    "[Stelle: Blatt Werte, Zeilen 7–7]",
  ]);
  assert.match(text, /^\| Eintrag 6 \|$/m);
  assert.equal(text.match(/^\| Posten \|$/gm)?.length, 3);
});

test("xlsx-Adapter sollte ein | in einer Zelle maskieren und einen Zeilenumbruch als <br> schreiben", async () => {
  const zeilen =
    `<row r="1"><c r="A1" t="inlineStr"><is><t>Kriterium</t></is></c></row>` +
    `<row r="2"><c r="A2" t="inlineStr"><is><t>Ja | vielleicht&#10;nein</t></is></c></row>`;
  const inhalt = mappe({ blatt: tabelle(zeilen) });

  const text = await xlsx.auszug(inhalt, fassung);

  assert.match(text, /^\| Ja \\\| vielleicht<br>nein \|$/m);
});

test("xlsx-Adapter sollte bei fehlerhaftem XML eines Blatts mit Exit 3 und dem Teilnamen abbrechen", async () => {
  const inhalt = mappe({ blatt: `<worksheet><sheetData><row r="1"><c r="A1"` });

  const aufruf = async () => xlsx.auszug(inhalt, fassung);

  await assert.rejects(
    aufruf,
    (f: unknown) => f instanceof Abbruch && f.code === 3 && /xl\/worksheets\/sheet1\.xml/.test(f.message),
  );
});
