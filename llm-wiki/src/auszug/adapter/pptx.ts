// Adapter für PowerPoint (pptx): eine Stelle je Folie in Anzeigereihenfolge (`[Stelle: Folie 2 – <Titel>]`).
// Der Titel (Platzhalter title/ctrTitle) steht nur in der Marke, darunter je Textabsatz eine Zeile
// (Textfelder, Gruppen und Tabellen in Dokumentreihenfolge; ohne Fußzeile, Foliennummer, Datum), danach `Notizen:` mit den Sprecher-Notizen.
import { posix } from "node:path";
import { Abbruch } from "../../abbruch.ts";
import type { Adapter } from "../adapter.ts";
import { stellenmarke } from "../adapter.ts";
import { OFFICE_REL, elemente, oeffnePaket } from "./office.ts";
import type { LiesTeil } from "./office.ts";
import {
  BILDLASTIG_BIS_ZEICHEN,
  mitTranskription,
  pruefeVorhandene,
  zerlegeTranskription,
} from "../stellentranskription.ts";

type Folie = { nummer: number; titel: string[]; text: string[]; notizen: string[]; hatBild: boolean };

export const pptx: Adapter = {
  name: "pptx",
  version: 1,
  endungen: [".pptx", ".pptm"],
  transkriptionJeStelle: "Folie",
  async auszug(inhalt, fassung) {
    const folien = await leseFolien(inhalt);
    const transkribiert = zerlegeTranskription(fassung.transkription ?? "", "Folie");
    pruefeVorhandene(transkribiert, folien.length, "Folie");
    return folien
      .map((f) => {
        const marke = stellenmarke("Folie", String(f.nummer), f.titel.join(" ").replace(/[[\]]/g, "") || undefined);
        let abschnitt = `${marke}\n`;
        if (f.text.length) abschnitt += `\n${f.text.join("\n")}\n`;
        if (f.notizen.length) abschnitt += `\nNotizen:\n\n${f.notizen.join("\n")}\n`;
        return mitTranskription(abschnitt, transkribiert.get(String(f.nummer)));
      })
      .join("\n");
  },
  async bildlastig(inhalt) {
    return (await leseFolien(inhalt))
      .filter((f) => f.hatBild && f.text.join("").length < BILDLASTIG_BIS_ZEICHEN)
      .map((f) => f.nummer);
  },
};

async function leseFolien(inhalt: Buffer): Promise<Folie[]> {
  const lies = await oeffnePaket(inhalt, "PowerPoint");
  const praesentation = await lies("ppt/presentation.xml");
  if (!praesentation) throw new Abbruch("PowerPoint-Datei nicht lesbar (ppt/presentation.xml fehlt).", 3);

  const folien: Folie[] = [];
  for (const pfad of folienPfade(praesentation, await beziehungen(lies, "ppt/presentation.xml"))) {
    folien.push(await leseFolie(lies, pfad, folien.length + 1));
  }
  return folien;
}

type Beziehung = { id: string; typ: string; pfad: string };

/** Beziehungen eines Teils; die Ziele als Pfade im Paket. */
async function beziehungen(lies: LiesTeil, teil: string): Promise<Beziehung[]> {
  const rels = await lies(posix.join(posix.dirname(teil), "_rels", posix.basename(teil) + ".rels"));
  return elemente(rels, "Relationship").map((r) => ({
    id: r.getAttribute("Id") ?? "",
    typ: r.getAttribute("Type") ?? "",
    pfad: ziel(teil, r.getAttribute("Target") ?? ""),
  }));
}

/** Pfade der Folien in Anzeigereihenfolge. Ein Verweis ohne Beziehung fällt weg, die Nummerierung rückt nach. */
function folienPfade(praesentation: Element, zuFolien: Beziehung[]): string[] {
  return elemente(praesentation, "p:sldId")
    .map((eintrag) => {
      const id = eintrag.getAttributeNS(OFFICE_REL, "id") ?? eintrag.getAttribute("r:id");
      return zuFolien.find((b) => b.id === id)?.pfad;
    })
    .filter((pfad): pfad is string => !!pfad);
}

/** Eine Folie mit ihrer Nummer im Auszug, Titel, Text und Notizen. */
async function leseFolie(lies: LiesTeil, pfad: string, nummer: number): Promise<Folie> {
  const folie = await lies(pfad);
  const { titel, text } = sortiereAbsaetze(folie);
  return {
    nummer,
    titel,
    text,
    notizen: await leseNotizen(lies, pfad),
    hatBild: elemente(folie, "p:pic").length > 0,
  };
}

/** Teilt die Absätze einer Folie in Titel und übrigen Text; leere Absätze und Vorlagenteile fallen weg. */
function sortiereAbsaetze(folie: Element | null): { titel: string[]; text: string[] } {
  const titel: string[] = [];
  const text: string[] = [];
  for (const absatz of elemente(folie, "a:p")) {
    const zeile = absatzText(absatz);
    if (!zeile) continue;
    const art = platzhalter(absatz);
    if (art && VORLAGE.has(art)) continue;
    (art && TITEL.has(art) ? titel : text).push(zeile);
  }
  return { titel, text };
}

/** Sprecher-Notizen einer Folie: die Absätze des Platzhalters body ihrer Notizfolie. */
async function leseNotizen(lies: LiesTeil, folienPfad: string): Promise<string[]> {
  const notizTeil = (await beziehungen(lies, folienPfad)).find((b) => b.typ.endsWith("/notesSlide"))?.pfad;
  if (!notizTeil) return [];
  return elemente(await lies(notizTeil), "a:p")
    .filter((a) => platzhalter(a) === "body")
    .map(absatzText)
    .filter(Boolean);
}

/** Platzhalter der Folienvorlage ohne Inhalt der Folie: Fußzeile, Foliennummer, Datum. */
const VORLAGE = new Set(["ftr", "sldNum", "dt"]);

/** Platzhalter, deren Absätze in die Marke wandern: Folientitel und Titel der Titelfolie. */
const TITEL = new Set(["title", "ctrTitle"]);

/** Pfad eines Beziehungsziels im Paket (relativ zum Ordner des Teils oder absolut). */
function ziel(teil: string, target: string): string {
  return target.startsWith("/") ? target.slice(1) : posix.normalize(posix.join(posix.dirname(teil), target));
}

/** Text eines Absatzes; Zeilenumbrüche (`<a:br>`) werden zu Leerzeichen. */
function absatzText(absatz: Element): string {
  let text = "";
  for (const e of elemente(absatz, "*")) {
    if (e.nodeName === "a:t") text += e.textContent ?? "";
    else if (e.nodeName === "a:br") text += " ";
  }
  return text.replace(/\s+/g, " ").trim();
}

/** Typ des Platzhalters der Form, in der der Absatz steht (`""` für eine Form ohne Platzhaltertyp, null außerhalb). */
function platzhalter(absatz: Element): string | null {
  for (let e = absatz.parentNode as Element | null; e; e = e.parentNode as Element | null) {
    if (e.nodeName === "p:sp") {
      const ph = elemente(e, "p:ph")[0];
      return ph ? (ph.getAttribute("type") ?? "body") : "";
    }
  }
  return null;
}
