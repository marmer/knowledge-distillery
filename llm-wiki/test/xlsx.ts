// Testhilfe: baut eine kleine, synthetische Excel-Datei (xlsx) ohne Fremdbibliothek.
// Texte stehen wie bei Excel in xl/sharedStrings.xml (Typ "s"), Zahlen direkt in der Zelle,
// `{ inline }` als Inline-String, `{ datum }` als Seriennummer mit Datumsformat (numFmtId 14). `null` lässt eine Zelle leer.
import { zip } from "./docx.ts";

export type Zelle = string | number | null | { inline: string } | { datum: number };
export type Blatt = { name: string; zeilen: Zelle[][] };

export function xlsx(blaetter: Blatt[]): Buffer {
  const texte: string[] = [];
  const textNr = (t: string) => {
    const i = texte.indexOf(t);
    return i >= 0 ? i : texte.push(t) - 1;
  };
  const spalte = (i: number) => String.fromCharCode(65 + i);
  const blattXml = (b: Blatt) => {
    const zeilen = b.zeilen
      .map((z, r) => {
        const zellen = z
          .map((wert, c) => {
            const ref = `${spalte(c)}${r + 1}`;
            if (wert === null) return "";
            if (typeof wert === "number") return `<c r="${ref}"><v>${wert}</v></c>`;
            if (typeof wert === "object" && "datum" in wert) return `<c r="${ref}" s="1"><v>${wert.datum}</v></c>`;
            if (typeof wert === "object") return `<c r="${ref}" t="inlineStr"><is><t>${xml(wert.inline)}</t></is></c>`;
            return `<c r="${ref}" t="s"><v>${textNr(wert)}</v></c>`;
          })
          .join("");
        return `<row r="${r + 1}">${zellen}</row>`;
      })
      .join("");
    return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${HAUPT}"><sheetData>${zeilen}</sheetData></worksheet>`;
  };
  const blattDateien = Object.fromEntries(blaetter.map((b, i) => [`xl/worksheets/sheet${i + 1}.xml`, blattXml(b)]));

  return zip({
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      "</Types>",
    "_rels/.rels":
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${RELS}">` +
      `<Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml":
      `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${HAUPT}" xmlns:r="${OFFICE}"><sheets>` +
      blaetter.map((b, i) => `<sheet name="${xml(b.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
      "</sheets></workbook>",
    "xl/_rels/workbook.xml.rels":
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${RELS}">` +
      blaetter
        .map(
          (_, i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join("") +
      `<Relationship Id="rIdS" Type="${OFFICE}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    ...blattDateien,
    "xl/styles.xml":
      `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="${HAUPT}"><cellXfs count="2">` +
      '<xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/></cellXfs></styleSheet>',
    "xl/sharedStrings.xml":
      `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="${HAUPT}">` +
      texte.map((t) => `<si><t xml:space="preserve">${xml(t)}</t></si>`).join("") +
      "</sst>",
  });
}

const HAUPT = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function xml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
