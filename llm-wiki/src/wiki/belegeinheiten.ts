// Belegeinheiten einer Seite (Schema, „Belegabdeckung“): Absatz, Listenelement und Tabellenzeile
// in Fach- und Quellenseiten tragen eine Fußnote. Ausgenommen sind Überschriften, Hinweiskästen
// (Callouts, auch Marken), reine Linklisten, Fußnotendefinitionen, Code, Text vor der ersten
// Überschrift ab Tiefe 2 (Einleitung), ein Abschnitt „Überblick“ sowie die Abschnitte „Einschätzung“ und „Fassungen“.
import type { Nodes, Paragraph, PhrasingContent, Root, RootContent, TableRow } from "mdast";
import { toString } from "mdast-util-to-string";
import { SEITENTYP, istInhaltsseite, seitentyp, type Seite } from "./seiten.ts";

/** Seitentypen, für die die Belegregel nicht gilt (Schema: Antwort-, Ziel-, Prüfkorb- und Retro-Seiten). */
const OHNE_BELEGPFLICHT = new Set<string>([SEITENTYP.ziel, SEITENTYP.antwort, SEITENTYP.pruefkorb, SEITENTYP.retro]);

/** Überschriften (ohne Beachtung der Schreibweise), unter denen nichts belegt sein muss. */
const AUSGENOMMENE_ABSCHNITTE = new Set(["überblick", "einschätzung", "fassungen"]);

const ROHE_FUSSNOTE = /\[\^[^\]\s]+\]/;

export type Belegeinheit = {
  art: "Absatz" | "Listenelement" | "Tabellenzeile";
  /** Zeile in der Datei (ab 1) */
  zeile: number;
  /** Anfang des Textes, zur Wiedererkennung */
  text: string;
  belegt: boolean;
};

export type Abdeckung = { einheiten: number; belegt: number };

export function gilBelegpflicht(seite: Seite): boolean {
  return istInhaltsseite(seite) && !OHNE_BELEGPFLICHT.has(seitentyp(seite));
}

function hatFussnote(knoten: Nodes): boolean {
  if (knoten.type === "footnoteReference") return true;
  if (knoten.type === "text") return ROHE_FUSSNOTE.test(knoten.value);
  return "children" in knoten && (knoten.children as Nodes[]).some(hatFussnote);
}

function istMarke(knoten: RootContent): boolean {
  return knoten.type === "blockquote" && /^\s*\[![a-zäöü-]+\]/i.test(toString(knoten));
}

/** Nur Links, Bilder und Trennzeichen: ein Verweis, keine Aussage. */
function istVerweis(inhalt: PhrasingContent[]): boolean {
  const linkTexte = new Set<PhrasingContent>();
  let hatLink = false;
  for (const kind of inhalt) {
    if (
      kind.type === "link" ||
      kind.type === "image" ||
      kind.type === "linkReference" ||
      kind.type === "imageReference"
    ) {
      hatLink = true;
      linkTexte.add(kind);
    }
  }
  if (!hatLink) return false;
  const rest = inhalt
    .filter((k) => !linkTexte.has(k))
    .map((k) => toString(k))
    .join("");
  return rest.replace(/[\s,;·|–—\-.:()]/g, "") === "";
}

function ueberleitung(absatz: Paragraph): boolean {
  return /:\s*$/.test(toString(absatz));
}

function kurz(text: string): string {
  const eine = text.replace(/\s+/g, " ").trim();
  return eine.length > 60 ? `${eine.slice(0, 57)}…` : eine;
}

function zeileDe(knoten: Nodes): number {
  return knoten.position?.start.line ?? 0;
}

/** Die Belegeinheiten einer Seite; leer für Seitentypen ohne Belegpflicht. */
export function belegeinheiten(seite: Seite): Belegeinheit[] {
  if (!gilBelegpflicht(seite)) return [];
  const einheiten: Belegeinheit[] = [];
  const baum: Root = seite.baum;

  const neu = (art: Belegeinheit["art"], knoten: Nodes, text: string, belegt: boolean) =>
    einheiten.push({ art, zeile: zeileDe(knoten), text: kurz(text), belegt });

  const liste = (knoten: Extract<RootContent, { type: "list" }>) => {
    const nurVerweise = knoten.children.every(
      (item) =>
        item.children.every((k) => k.type === "list" || (k.type === "paragraph" && istVerweis(k.children))) &&
        item.children.some((k) => k.type === "paragraph"),
    );
    if (nurVerweise) return;
    for (const item of knoten.children) {
      const markiert = item.children.some(istMarke);
      const eigene = item.children.filter((k) => k.type !== "list" && !istMarke(k));
      const text = eigene.map((k) => toString(k)).join(" ");
      const ueber =
        eigene.length > 0 &&
        eigene.every((k) => k.type === "paragraph") &&
        item.children.some((k) => k.type === "list") &&
        ueberleitung(eigene[eigene.length - 1] as Paragraph);
      if (text.trim() && !ueber) neu("Listenelement", item, text, markiert || eigene.some(hatFussnote));
      for (const kind of item.children) if (kind.type === "list") liste(kind);
      for (const kind of item.children) if (kind.type === "blockquote" && !istMarke(kind)) besuche(kind.children);
    }
  };

  const zeilenText = (zeile: TableRow) => zeile.children.map((z) => toString(z)).join(" | ");

  const besuche = (knoten: RootContent[]) => {
    knoten.forEach((k, i) => {
      if (k.type === "paragraph") {
        const markiert = knoten[i + 1] !== undefined && istMarke(knoten[i + 1]);
        if (!istVerweis(k.children) && !ueberleitung(k)) neu("Absatz", k, toString(k), markiert || hatFussnote(k));
      } else if (k.type === "list") liste(k);
      else if (k.type === "table") {
        for (const zeile of k.children.slice(1)) {
          if (zeilenText(zeile).replace(/[\s|]/g, "") !== "")
            neu("Tabellenzeile", zeile, zeilenText(zeile), hatFussnote(zeile));
        }
      } else if (k.type === "blockquote" && !istMarke(k)) besuche(k.children);
    });
  };

  const belegpflichtig: RootContent[] = []; // Blöcke außerhalb der ausgenommenen Abschnitte
  let ausgenommenAb = 0; // Tiefe der Überschrift, unter der alles ausgenommen ist (0 = nein)
  let einleitung = true; // vor der ersten Überschrift ab Tiefe 2
  for (const k of baum.children) {
    if (k.type === "heading") {
      if (ausgenommenAb > 0 && k.depth <= ausgenommenAb) ausgenommenAb = 0;
      if (k.depth >= 2) einleitung = false;
      if (ausgenommenAb === 0 && AUSGENOMMENE_ABSCHNITTE.has(toString(k).trim().toLowerCase())) ausgenommenAb = k.depth;
      continue;
    }
    if (einleitung || ausgenommenAb > 0) continue;
    belegpflichtig.push(k);
  }
  besuche(belegpflichtig);
  return einheiten;
}

export function abdeckung(einheiten: Belegeinheit[]): Abdeckung {
  return { einheiten: einheiten.length, belegt: einheiten.filter((e) => e.belegt).length };
}
