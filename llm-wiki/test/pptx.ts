// Testhilfe: baut eine kleine, synthetische PowerPoint-Datei (pptx) ohne Fremdbibliothek.
// Je Folie: optionaler Titel (Platzhalter "title"), Textabsätze in einem Textfeld, Fußzeile/Foliennummer/Datum
// (Platzhalter ftr/sldNum/dt, gehören nicht in den Auszug) und optionale
// Sprecher-Notizen (Notizfolie mit Platzhalter "body" und einer Foliennummer, die nicht in den Auszug gehört).
// `reihenfolge` legt die Anzeigereihenfolge fest (Indizes der Folien), unabhängig von den Dateinamen.
import { zip } from "./docx.ts";

export type Folie = { titel?: string; texte?: string[]; notizen?: string[]; bild?: boolean };

/** `ersetze` überschreibt Teile des Pakets (Pfad → Inhalt) oder entfernt sie (Pfad → null), etwa für beschädigte Pakete. */
export function pptx(
  folien: Folie[],
  reihenfolge = folien.map((_, i) => i),
  ersetze: Record<string, string | null> = {},
): Buffer {
  const absaetze = (texte: string[]) => texte.map((t) => `<a:p><a:r><a:t>${xml(t)}</a:t></a:r></a:p>`).join("");
  const form = (id: number, platzhalter: string | null, texte: string[]) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Form ${id}"/><p:cNvSpPr/><p:nvPr>` +
    (platzhalter ? `<p:ph type="${platzhalter}"/>` : "") +
    `</p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/>${absaetze(texte)}</p:txBody></p:sp>`;
  const dateien: Record<string, string> = {};
  folien.forEach((f, i) => {
    const n = i + 1;
    const formen =
      (f.titel !== undefined ? form(2, "title", [f.titel]) : "") +
      form(3, null, f.texte ?? []) +
      (f.bild ? BILD : "") +
      form(5, "ftr", ["Fußzeile Projekt"]) +
      form(6, "sldNum", [String(n)]) +
      form(7, "dt", ["01.01.2026"]);
    dateien[`ppt/slides/slide${n}.xml`] =
      `<?xml version="1.0" encoding="UTF-8"?><p:sld ${NS}><p:cSld><p:spTree>${formen}</p:spTree></p:cSld></p:sld>`;
    dateien[`ppt/slides/_rels/slide${n}.xml.rels`] =
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${RELS}">` +
      (f.notizen
        ? `<Relationship Id="rId2" Type="${OFFICE}/notesSlide" Target="../notesSlides/notesSlide${n}.xml"/>`
        : "") +
      "</Relationships>";
    if (f.notizen) {
      dateien[`ppt/notesSlides/notesSlide${n}.xml`] =
        `<?xml version="1.0" encoding="UTF-8"?><p:notes ${NS}><p:cSld><p:spTree>` +
        form(2, "sldImg", []) +
        form(3, "body", f.notizen) +
        form(4, "sldNum", [String(n)]) +
        "</p:spTree></p:cSld></p:notes>";
    }
  });

  const teile: Record<string, string | null> = {
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      "</Types>",
    "_rels/.rels":
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${RELS}">` +
      `<Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="ppt/presentation.xml"/></Relationships>`,
    "ppt/presentation.xml":
      `<?xml version="1.0" encoding="UTF-8"?><p:presentation ${NS}><p:sldIdLst>` +
      reihenfolge.map((i) => `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`).join("") +
      "</p:sldIdLst></p:presentation>",
    "ppt/_rels/presentation.xml.rels":
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${RELS}">` +
      folien
        .map((_, i) => `<Relationship Id="rId${i + 10}" Type="${OFFICE}/slide" Target="slides/slide${i + 1}.xml"/>`)
        .join("") +
      "</Relationships>",
    ...dateien,
    ...ersetze,
  };
  return zip(Object.fromEntries(Object.entries(teile).filter((e): e is [string, string] => e[1] !== null)));
}

/** Ein Bild auf der Folie (Bildform `p:pic`, ohne eingebettete Bilddatei). */
const BILD =
  '<p:pic><p:nvPicPr><p:cNvPr id="9" name="Bild 9"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill/><p:spPr/></p:pic>';

const RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  `xmlns:r="${OFFICE}" ` +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

function xml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
