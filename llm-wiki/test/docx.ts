// Testhilfe: baut eine kleine, synthetische Word-Datei (docx) ohne Fremdbibliothek.
// Absätze mit `stil` (z. B. "Heading1") werden über word/styles.xml als Überschrift
// ausgewiesen, so wie Word es mit den eingebauten Formatvorlagen tut.
import { crc32 } from "node:zlib";

export type Absatz = { text: string; stil?: string; fett?: boolean } | { tabelle: string[][] };

const STILE: Record<string, string> = {
  Heading1: "heading 1",
  Heading2: "heading 2",
  Heading3: "heading 3",
};

export function docx(absaetze: Absatz[]): Buffer {
  const w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const lauf = (text: string, fett = false) =>
    `<w:r>${fett ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
  const koerper = absaetze
    .map((a) => {
      if ("tabelle" in a) {
        const zeilen = a.tabelle
          .map((z) => `<w:tr>${z.map((zelle) => `<w:tc><w:p>${lauf(zelle)}</w:p></w:tc>`).join("")}</w:tr>`)
          .join("");
        return `<w:tbl>${zeilen}</w:tbl>`;
      }
      const stil = a.stil ? `<w:pPr><w:pStyle w:val="${a.stil}"/></w:pPr>` : "";
      return `<w:p>${stil}${lauf(a.text, a.fett)}</w:p>`;
    })
    .join("");
  const stile = Object.entries(STILE)
    .map(([id, name]) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`)
    .join("");

  return zip({
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      "</Types>",
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      "</Relationships>",
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?><w:document ${w}><w:body>${koerper}</w:body></w:document>`,
    "word/styles.xml": `<?xml version="1.0" encoding="UTF-8"?><w:styles ${w}>${stile}</w:styles>`,
  });
}

function xml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Minimales ZIP-Archiv ohne Kompression (Methode 0 „stored“). */
export function zip(dateien: Record<string, string>): Buffer {
  const lokal: Buffer[] = [];
  const zentral: Buffer[] = [];
  let versatz = 0;
  for (const [name, inhalt] of Object.entries(dateien)) {
    const n = Buffer.from(name, "utf8");
    const d = Buffer.from(inhalt, "utf8");
    const pruef = crc32(d);

    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0);
    kopf.writeUInt16LE(20, 4);
    kopf.writeUInt16LE(0x0800, 6); // Dateiname in UTF-8
    kopf.writeUInt32LE(pruef, 14);
    kopf.writeUInt32LE(d.length, 18);
    kopf.writeUInt32LE(d.length, 22);
    kopf.writeUInt16LE(n.length, 26);
    lokal.push(kopf, n, d);

    const eintrag = Buffer.alloc(46);
    eintrag.writeUInt32LE(0x02014b50, 0);
    eintrag.writeUInt16LE(20, 4);
    eintrag.writeUInt16LE(20, 6);
    eintrag.writeUInt16LE(0x0800, 8);
    eintrag.writeUInt32LE(pruef, 16);
    eintrag.writeUInt32LE(d.length, 20);
    eintrag.writeUInt32LE(d.length, 24);
    eintrag.writeUInt16LE(n.length, 28);
    eintrag.writeUInt32LE(versatz, 42);
    zentral.push(eintrag, n);

    versatz += kopf.length + n.length + d.length;
  }
  const verzeichnis = Buffer.concat(zentral);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0);
  ende.writeUInt16LE(Object.keys(dateien).length, 8);
  ende.writeUInt16LE(Object.keys(dateien).length, 10);
  ende.writeUInt32LE(verzeichnis.length, 12);
  ende.writeUInt32LE(versatz, 16);
  return Buffer.concat([...lokal, verzeichnis, ende]);
}
