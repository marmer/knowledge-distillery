// Adapter für PowerPoint (pptx): eine Stelle je Folie in Anzeigereihenfolge (`[Stelle: Folie 2 – <Titel>]`).
// Der Titel (Platzhalter title/ctrTitle) steht nur in der Marke, darunter je Textabsatz eine Zeile
// (Textfelder, Gruppen und Tabellen in Dokumentreihenfolge; ohne Fußzeile, Foliennummer, Datum), danach `Notizen:` mit den Sprecher-Notizen.
import { posix } from "node:path";
import { Abbruch } from "../../abbruch.ts";
import type { Adapter } from "../adapter.ts";
import { stellenmarke } from "../adapter.ts";
import { OFFICE_REL, elemente, oeffnePaket } from "./office.ts";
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
  /** Ziele der Beziehungen eines Teils, als Pfade im Paket. */
  const beziehungen = async (teil: string) => {
    const rels = await lies(posix.join(posix.dirname(teil), "_rels", posix.basename(teil) + ".rels"));
    return elemente(rels, "Relationship").map((r) => ({
      id: r.getAttribute("Id") ?? "",
      typ: r.getAttribute("Type") ?? "",
      pfad: ziel(teil, r.getAttribute("Target") ?? ""),
    }));
  };

  const praesentation = await lies("ppt/presentation.xml");
  if (!praesentation) throw new Abbruch("PowerPoint-Datei nicht lesbar (ppt/presentation.xml fehlt).", 3);
  const zuFolien = await beziehungen("ppt/presentation.xml");

  const folien: Folie[] = [];
  let nummer = 0;
  for (const eintrag of elemente(praesentation, "p:sldId")) {
    const id = eintrag.getAttributeNS(OFFICE_REL, "id") ?? eintrag.getAttribute("r:id");
    const pfad = zuFolien.find((b) => b.id === id)?.pfad;
    if (!pfad) continue;
    nummer++;
    const folie = await lies(pfad);
    const titel: string[] = [];
    const text: string[] = [];
    for (const absatz of elemente(folie, "a:p")) {
      const zeile = absatzText(absatz);
      if (!zeile) continue;
      const art = platzhalter(absatz);
      if (art && VORLAGE.has(art)) continue;
      (art === "title" || art === "ctrTitle" ? titel : text).push(zeile);
    }
    const notizTeil = (await beziehungen(pfad)).find((b) => b.typ.endsWith("/notesSlide"))?.pfad;
    const notizen = notizTeil
      ? elemente(await lies(notizTeil), "a:p")
          .filter((a) => platzhalter(a) === "body")
          .map(absatzText)
          .filter(Boolean)
      : [];

    folien.push({ nummer, titel, text, notizen, hatBild: elemente(folie, "p:pic").length > 0 });
  }
  return folien;
}

/** Platzhalter der Folienvorlage ohne Inhalt der Folie: Fußzeile, Foliennummer, Datum. */
const VORLAGE = new Set(["ftr", "sldNum", "dt"]);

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
