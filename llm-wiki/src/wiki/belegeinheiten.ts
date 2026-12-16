// Belegeinheiten einer Seite (Schema, „Belegabdeckung“): Absatz, Listenelement und Tabellenzeile
// in Fach- und Quellenseiten tragen eine Fußnote. Ausgenommen sind Überschriften, Hinweiskästen
// (Callouts, auch Marken), reine Linklisten, Fußnotendefinitionen, Code, Text vor der ersten
// Überschrift ab Tiefe 2 (Einleitung), ein Abschnitt „Überblick“ sowie die Abschnitte „Einschätzung“ und „Fassungen“.
import type { Heading, ListItem, Nodes, Paragraph, PhrasingContent, Root, RootContent, Table, TableRow } from "mdast";
import { toString } from "mdast-util-to-string";
import { SEITENTYP, type Seite, istInhaltsseite, seitentyp } from "./seiten.ts";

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

type Liste = Extract<RootContent, { type: "list" }>;

/** Nimmt eine Belegeinheit entgegen (Art, Knoten für die Zeile, Text, belegt?). */
type Sammler = (art: Belegeinheit["art"], knoten: Nodes, text: string, belegt: boolean) => void;

/** Die Belegeinheiten einer Seite; leer für Seitentypen ohne Belegpflicht. */
export function belegeinheiten(seite: Seite): Belegeinheit[] {
  if (!gilBelegpflicht(seite)) return [];
  const einheiten: Belegeinheit[] = [];
  const neu: Sammler = (art, knoten, text, belegt) =>
    einheiten.push({ art, zeile: zeileDe(knoten), text: kurz(text), belegt });
  besuche(belegpflichtigeBloecke(seite.baum), neu);
  return einheiten;
}

/** Zustand beim Durchlauf der Überschriften: unter welcher Tiefe alles ausgenommen ist (0 = nein), und ob noch die Einleitung läuft. */
type Abschnitt = { ausgenommenAb: number; einleitung: boolean };

/** Blöcke außerhalb der Einleitung und der ausgenommenen Abschnitte, in Dokumentreihenfolge. */
function belegpflichtigeBloecke(baum: Root): RootContent[] {
  const belegpflichtig: RootContent[] = [];
  let abschnitt: Abschnitt = { ausgenommenAb: 0, einleitung: true };
  for (const k of baum.children) {
    if (k.type === "heading") abschnitt = naechsterAbschnitt(abschnitt, k);
    else if (!abschnitt.einleitung && abschnitt.ausgenommenAb === 0) belegpflichtig.push(k);
  }
  return belegpflichtig;
}

function naechsterAbschnitt(abschnitt: Abschnitt, ueberschrift: Heading): Abschnitt {
  const offen =
    abschnitt.ausgenommenAb > 0 && ueberschrift.depth <= abschnitt.ausgenommenAb ? 0 : abschnitt.ausgenommenAb;
  const ausgenommen = AUSGENOMMENE_ABSCHNITTE.has(toString(ueberschrift).trim().toLowerCase());
  return {
    ausgenommenAb: offen === 0 && ausgenommen ? ueberschrift.depth : offen,
    einleitung: abschnitt.einleitung && ueberschrift.depth < 2,
  };
}

function besuche(knoten: RootContent[], neu: Sammler): void {
  knoten.forEach((k, i) => {
    if (k.type === "paragraph") {
      const markiert = knoten[i + 1] !== undefined && istMarke(knoten[i + 1]);
      if (!istVerweis(k.children) && !ueberleitung(k)) neu("Absatz", k, toString(k), markiert || hatFussnote(k));
    } else if (k.type === "list") listeBesuchen(k, neu);
    else if (k.type === "table") tabelleBesuchen(k, neu);
    else if (k.type === "blockquote" && !istMarke(k)) besuche(k.children, neu);
  });
}

function listeBesuchen(knoten: Liste, neu: Sammler): void {
  if (nurVerweise(knoten)) return;
  for (const item of knoten.children) {
    listenElement(item, neu);
    for (const kind of item.children) if (kind.type === "list") listeBesuchen(kind, neu);
    for (const kind of item.children) if (kind.type === "blockquote" && !istMarke(kind)) besuche(kind.children, neu);
  }
}

/** Eine Liste aus lauter Verweisen (Linklisten) ist keine Belegeinheit. */
function nurVerweise(knoten: Liste): boolean {
  return knoten.children.every(
    (item) =>
      item.children.every((k) => k.type === "list" || (k.type === "paragraph" && istVerweis(k.children))) &&
      item.children.some((k) => k.type === "paragraph"),
  );
}

function listenElement(item: ListItem, neu: Sammler): void {
  const markiert = item.children.some(istMarke);
  const eigene = item.children.filter((k) => k.type !== "list" && !istMarke(k));
  const text = eigene.map((k) => toString(k)).join(" ");
  if (text.trim() && !ueberleitungsElement(item, eigene)) {
    neu("Listenelement", item, text, markiert || eigene.some(hatFussnote));
  }
}

/** Ein Listenelement, das nur einleitet (Text endet mit Doppelpunkt, darunter eine Unterliste), ist keine Aussage. */
function ueberleitungsElement(item: ListItem, eigene: ListItem["children"]): boolean {
  return (
    eigene.length > 0 &&
    eigene.every((k) => k.type === "paragraph") &&
    item.children.some((k) => k.type === "list") &&
    ueberleitung(eigene[eigene.length - 1] as Paragraph)
  );
}

function tabelleBesuchen(knoten: Table, neu: Sammler): void {
  for (const zeile of knoten.children.slice(1)) {
    if (zeilenText(zeile).replace(/[\s|]/g, "") !== "")
      neu("Tabellenzeile", zeile, zeilenText(zeile), hatFussnote(zeile));
  }
}

const zeilenText = (zeile: TableRow) => zeile.children.map((z) => toString(z)).join(" | ");

export function abdeckung(einheiten: Belegeinheit[]): Abdeckung {
  return { einheiten: einheiten.length, belegt: einheiten.filter((e) => e.belegt).length };
}
