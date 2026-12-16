// Adapter für Excel (xlsx): eine Stelle je Blatt (`[Stelle: Blatt <Name>]`), der Inhalt des Blatts als
// GFM-Tabelle (erste Zeile = Kopf). Ein großes Blatt (mehr belegte Zeilen als die Grenze auf der Ziel-Seite)
// wird in Zeilenbereiche geteilt (`[Stelle: Blatt <Name>, Zeilen <a>–<b>]`, Zeilennummern des Blatts; die
// Kopfzeile steht in jedem Bereich). Leere Zeilen und Spalten am Rand entfallen.
// Werte stehen so da, wie sie gespeichert sind (keine Zahlformate), außer Datumswerte: die
// erscheinen als TT.MM.JJJJ, weil die gespeicherte Seriennummer niemand lesen kann.
import { Abbruch } from "../../abbruch.ts";
import type { Adapter } from "../adapter.ts";
import { stellenmarke } from "../adapter.ts";
import { OFFICE_REL, elemente, oeffnePaket } from "./office.ts";

export const xlsx: Adapter = {
  name: "xlsx",
  version: 1,
  endungen: [".xlsx", ".xlsm"],
  zielAbhaengig: true,
  async auszug(inhalt, fassung) {
    const lies = await oeffnePaket(inhalt, "Excel");

    const arbeitsmappe = await lies("xl/workbook.xml");
    if (!arbeitsmappe) throw new Abbruch("Excel-Datei nicht lesbar (xl/workbook.xml fehlt).", 3);
    const ziele = new Map(
      elemente(await lies("xl/_rels/workbook.xml.rels"), "Relationship").map((r) => [
        r.getAttribute("Id"),
        r.getAttribute("Target") ?? "",
      ]),
    );
    const texte = elemente(await lies("xl/sharedStrings.xml"), "si").map(text);
    const datumsStile = datumsformate(await lies("xl/styles.xml"));

    const teile: string[] = [];
    for (const blatt of elemente(arbeitsmappe, "sheet")) {
      const ziel = ziele.get(blatt.getAttributeNS(OFFICE_REL, "id") ?? blatt.getAttribute("r:id")) ?? "";
      const pfad = ziel.startsWith("/") ? ziel.slice(1) : `xl/${ziel}`;
      const zeilen = tabelle(await lies(pfad), texte, datumsStile);
      const name = blatt.getAttribute("name") ?? "";
      if (zeilen.length <= fassung.excelZeilen) {
        const marke = stellenmarke("Blatt", name);
        teile.push(zeilen.length ? `${marke}\n\n${gfm(zeilen.map((z) => z.werte))}\n` : `${marke}\n`);
        continue;
      }
      for (let von = 0; von < zeilen.length; von += fassung.excelZeilen) {
        const bereich = zeilen.slice(von, von + fassung.excelZeilen);
        const marke = stellenmarke("Blatt", `${name}, Zeilen ${bereich[0].nr}–${bereich.at(-1)!.nr}`);
        const mitKopf = von === 0 ? bereich : [zeilen[0], ...bereich];
        teile.push(`${marke}\n\n${gfm(mitKopf.map((z) => z.werte))}\n`);
      }
    }
    return teile.join("\n");
  },
};

/** Text aller `<t>` (auch Rich Text), ohne phonetische Hilfen (`<rPh>`). */
function text(e: Element): string {
  return elemente(e, "t")
    .filter((t) => (t.parentNode as Element | null)?.nodeName !== "rPh")
    .map((t) => t.textContent ?? "")
    .join("");
}

type Zeile = { nr: number; werte: string[] };

/** Zeilen des Blatts mit ihrer Zeilennummer, ohne leere Zeilen und leere Randspalten. */
function tabelle(blatt: Element | null, texte: string[], datumsStile: Set<number>): Zeile[] {
  const zeilen: Zeile[] = [];
  let nr = 0;
  for (const zeile of elemente(blatt, "row")) {
    nr = Number(zeile.getAttribute("r")) || nr + 1;
    const werte: string[] = [];
    for (const zelle of elemente(zeile, "c")) {
      const spalte = spaltenNummer(zelle.getAttribute("r")) ?? werte.length;
      werte[spalte] = wert(zelle, texte, datumsStile);
    }
    if (werte.some((w) => w && w.trim() !== "")) zeilen.push({ nr, werte: Array.from(werte, (w) => w ?? "") });
  }
  if (zeilen.length === 0) return [];
  const belegt = (s: number) => zeilen.some((z) => (z.werte[s] ?? "").trim() !== "");
  const breite = Math.max(...zeilen.map((z) => z.werte.length));
  let erste = 0;
  while (!belegt(erste)) erste++;
  let letzte = breite - 1;
  while (!belegt(letzte)) letzte--;
  return zeilen.map((z) => ({
    nr: z.nr,
    werte: Array.from({ length: letzte - erste + 1 }, (_, i) => z.werte[erste + i] ?? ""),
  }));
}

function spaltenNummer(ref: string | null): number | null {
  const buchstaben = /^[A-Z]+/.exec(ref ?? "")?.[0];
  if (!buchstaben) return null;
  return [...buchstaben].reduce((n, b) => n * 26 + (b.codePointAt(0) ?? 0) - 64, 0) - 1;
}

function wert(zelle: Element, texte: string[], datumsStile: Set<number>): string {
  const typ = zelle.getAttribute("t");
  const v = elemente(zelle, "v")[0]?.textContent ?? "";
  switch (typ) {
    case "s":
      return texte[Number(v)] ?? "";
    case "inlineStr":
      return elemente(zelle, "is").map(text).join("");
    case "b":
      return v === "1" ? "WAHR" : "FALSCH";
    case "str":
    case "e":
      return v;
    default: {
      const stil = Number(zelle.getAttribute("s") ?? -1);
      return v !== "" && datumsStile.has(stil) ? datum(Number(v)) : v;
    }
  }
}

/** Indizes der Zellformate (cellXfs), deren Zahlformat ein Datum ist. */
const SCHLUSSZEICHEN = new Map([
  ['"', '"'],
  ["[", "]"],
]);

/**
 * Text in Anführungszeichen und Abschnitte in [] entfernen (wie /"[^"]*"|\[[^\]]*\]/g), ohne Regex: deren Suche
 * wird bei vielen offenen [ quadratisch. Ein Öffnungszeichen ohne passendes Schlusszeichen bleibt stehen.
 */
function ohneTextUndFarben(code: string): string {
  const letzteAnfuehrung = code.lastIndexOf('"');
  const letzteKlammer = code.lastIndexOf("]");
  let ergebnis = "";
  let pos = 0;
  let i = 0;
  while (i < code.length) {
    const zeichen = code[i];
    const schluss = SCHLUSSZEICHEN.get(zeichen);
    const letzter = zeichen === '"' ? letzteAnfuehrung : letzteKlammer;
    const ende = schluss !== undefined && i + 1 <= letzter ? code.indexOf(schluss, i + 1) : -1;
    if (ende < 0) {
      i++;
      continue;
    }
    ergebnis += code.slice(pos, i);
    pos = ende + 1;
    i = pos;
  }
  return ergebnis + code.slice(pos);
}

function datumsformate(stile: Element | null): Set<number> {
  const eigene = new Map(
    elemente(stile, "numFmt").map((f) => [Number(f.getAttribute("numFmtId")), f.getAttribute("formatCode") ?? ""]),
  );
  const istDatum = (id: number) => {
    if ((id >= 14 && id <= 17) || id === 22) return true;
    const code = eigene.get(id);
    if (code === undefined) return false;
    // Text in Anführungszeichen und Farben/Bedingungen in [] zählen nicht.
    const ohne = ohneTextUndFarben(code);
    return /[dmy]/i.test(ohne) && !/[hs]/i.test(ohne);
  };
  const xfs = elemente(stile, "cellXfs")[0];
  const ergebnis = new Set<number>();
  elemente(xfs ?? null, "xf").forEach((xf, i) => {
    if (istDatum(Number(xf.getAttribute("numFmtId") ?? 0))) ergebnis.add(i);
  });
  return ergebnis;
}

/** Excel-Seriennummer (1900er-System) → TT.MM.JJJJ. */
function datum(serie: number): string {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(serie) * 86_400_000);
  const zwei = (n: number) => String(n).padStart(2, "0");
  return `${zwei(d.getUTCDate())}.${zwei(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/**
 * Maskiert `|` als `\|`. Ein Backslash vor | würde das | sonst nicht maskieren: die Backslashes davor werden
 * verdoppelt. Ohne Regex, weil die Suche nach Backslash-Läufen bei langen Läufen quadratisch würde.
 */
function maskierePipes(text: string): string {
  let aus = "";
  let lauf = 0;
  for (const zeichen of text) {
    if (zeichen === "|") {
      aus += "\\".repeat(lauf) + String.raw`\|`;
    } else {
      aus += zeichen;
    }
    lauf = zeichen === "\\" ? lauf + 1 : 0;
  }
  return aus;
}

/** GFM-Tabelle; `|` maskiert, Zeilenumbrüche in Zellen als `<br>`. */
function gfm(zeilen: string[][]): string {
  const zelle = (w: string) => maskierePipes(w.trim()).replace(/\r?\n/g, "<br>");
  const zeile = (z: string[]) => `| ${z.map(zelle).join(" | ")} |`;
  const [kopf, ...rest] = zeilen;
  return [zeile(kopf), zeile(kopf.map(() => "---")), ...rest.map(zeile)].join("\n");
}
