// Adapter für PDF (pdfjs-dist, ADR 0005): eine Stelle je Seite (`[Stelle: Seite 3]`), darunter
// der Text der Seite in Lesereihenfolge, eine Zeile je Textzeile. Seiten ohne Text (z. B. Scans)
// erscheinen nur als Marke; hat das ganze Dokument keinen Text, meldet `auszug` das wie bei leeren Vorlagen.
import { OPS, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { Abbruch } from "../../abbruch.ts";
import type { Adapter } from "../adapter.ts";
import { stellenmarke } from "../adapter.ts";
import {
  BILDLASTIG_BIS_ZEICHEN,
  mitTranskription,
  pruefeVorhandene,
  zerlegeTranskription,
} from "../stellentranskription.ts";

type Textstueck = { str: string; hasEOL?: boolean; transform?: number[] };

type Seite = { nummer: number; text: string; hatBild: boolean };

const BILD_OPERATOREN = new Set<number>([
  OPS.paintImageXObject,
  OPS.paintInlineImageXObject,
  OPS.paintImageMaskXObject,
]);

export const pdf: Adapter = {
  name: "pdf",
  version: 1,
  endungen: [".pdf"],
  transkriptionJeStelle: "Seite",
  async auszug(inhalt, fassung) {
    const seiten = await leseSeiten(inhalt, false);
    const transkribiert = zerlegeTranskription(fassung.transkription ?? "", "Seite");
    pruefeVorhandene(transkribiert, seiten.length, "Seite");
    return seiten
      .map((s) => {
        const marke = stellenmarke("Seite", String(s.nummer));
        return mitTranskription(s.text ? `${marke}\n\n${s.text}\n` : `${marke}\n`, transkribiert.get(String(s.nummer)));
      })
      .join("\n");
  },
  async bildlastig(inhalt) {
    return (await leseSeiten(inhalt, true))
      .filter((s) => s.hatBild && s.text.replace(/\s+/g, "").length < BILDLASTIG_BIS_ZEICHEN)
      .map((s) => s.nummer);
  },
};

async function leseSeiten(inhalt: Buffer, mitBildern: boolean): Promise<Seite[]> {
  const laden = getDocument({
    data: new Uint8Array(inhalt),
    verbosity: 0,
    useSystemFonts: false,
    stopAtErrors: false,
  });
  let dokument;
  try {
    dokument = await laden.promise;
  } catch (fehler) {
    await laden.destroy();
    throw new Abbruch(`PDF-Datei nicht lesbar (${(fehler as Error).message}).`, 3);
  }
  try {
    const seiten: Seite[] = [];
    for (let nummer = 1; nummer <= dokument.numPages; nummer++) {
      const seite = await dokument.getPage(nummer);
      const { items } = await seite.getTextContent();
      const hatBild =
        mitBildern && (await seite.getOperatorList()).fnArray.some((op: number) => BILD_OPERATOREN.has(op));
      seiten.push({ nummer, text: zeilen(items as Textstueck[]), hatBild });
      seite.cleanup();
    }
    return seiten;
  } finally {
    await laden.destroy();
  }
}

/** Fügt die Textstücke zu Zeilen zusammen: neue Zeile bei Zeilenende oder Sprung der Grundlinie. */
function zeilen(stuecke: Textstueck[]): string {
  const ergebnis: string[] = [];
  let zeile = "";
  let y: number | undefined;
  const umbruch = () => {
    const z = zeile.replace(/\s+/g, " ").trim();
    if (z) ergebnis.push(z);
    zeile = "";
  };
  for (const s of stuecke) {
    if (typeof s.str !== "string") continue;
    const neuesY = s.transform?.[5];
    if (y !== undefined && neuesY !== undefined && Math.abs(neuesY - y) > 2 && s.str.trim()) umbruch();
    if (neuesY !== undefined && s.str.trim()) y = neuesY;
    zeile += s.str;
    if (s.hasEOL) umbruch();
  }
  umbruch();
  return ergebnis.join("\n");
}
