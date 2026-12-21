// Regel: Zahlen, Daten und Zitate einer belegten Aussage stehen wörtlich in der belegten Stelle.
// Belegte Aussage = Text eines Absatzes (oder einer Tabellenzelle, Überschrift) seit der vorigen
// Fußnote bis zur Fußnote. Folgen mehrere Fußnoten direkt aufeinander, genügt es, wenn der Wert
// in einer ihrer Stellen steht. Ob die Stelle die Aussage inhaltlich trägt, prüft der Agent (Skill ingest).
import type { Nodes, Parent, Root } from "mdast";
import { toString } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { type Befund, type Regel, laufVon } from "../regel.ts";
import { type Laufspeicher, ladeStellen, textDerStelle } from "../../auszug/stellen.ts";
import { type Seite, istInhaltsseite } from "../../wiki/seiten.ts";
import { type Beleg, belegeAufFassungen } from "../../wiki/belege.ts";
import { type Register, ladeRegister } from "../../quellen/register.ts";

/** Zahlen und Daten: 14, 3,5, 1.200, 12.03.2026, 2026 */
const ZAHL = /\d+(?:[.,:/]\d+)*/g;
/**
 * Zitate in deutschen, englischen, französischen und geraden Anführungszeichen. Je Öffnungszeichen gilt das erste
 * passende Schlusszeichen: „…“ (auch ” und "), “…”, »…« und "…". Ohne Regex, weil deren Suche bei vielen offenen
 * Anführungszeichen quadratisch wird.
 */
const ZITAT_SCHLUSS = new Map<string, string>([
  ["„", '“”"'],
  ["“", "”"],
  ["»", "«"],
  ['"', '"'],
]);
/** Der Kopf einer Marke (Callout-Zeile mit Kennung) ist keine prüfbare Aussage und zählt nicht als Zahl. */
const MARKENKOPF = /^\[!(widerspruch|unbelegt)\][+-]?[ \t]*(?:[WU]-\d+(?![\w-])[ \t:]*)?/i;

const BLOECKE = new Set(["paragraph", "heading", "tableCell"]);

type Aussage = { text: string; labels: string[] };

export const woertlich: Regel = {
  name: "woertlich",
  async pruefe(wiki) {
    const { wurzel, seiten } = wiki;
    const lauf = laufVon(wiki);
    const register = ladeRegister(wurzel);
    const seitenGeprueft = seiten.filter(istInhaltsseite);
    // Seiten begrenzt parallel prüfen (Stellen-Laden ist I/O-lastig); Ergebnisse bleiben seitenweise in Reihenfolge.
    const proSeite: Befund[][] = new Array(seitenGeprueft.length);
    let naechste = 0;
    const arbeiter = Array.from({ length: Math.min(8, seitenGeprueft.length) }, async () => {
      while (naechste < seitenGeprueft.length) {
        const i = naechste++;
        proSeite[i] = await pruefeSeite(wurzel, register, lauf, seitenGeprueft[i]);
      }
    });
    await Promise.all(arbeiter);
    return proSeite.flat();
  },
};

async function pruefeSeite(wurzel: string, register: Register, lauf: Laufspeicher, seite: Seite): Promise<Befund[]> {
  const belege = new Map<string, Beleg>(
    belegeAufFassungen(wurzel, register, seite.frontmatter?.sources).map((b) => [b.id, b]),
  );
  const befunde: Befund[] = [];
  for (const aussage of aussagen(seite.baum)) {
    const stellen = await stellenDerAussage(lauf, aussage, belege);
    if (stellen.length === 0) continue;
    for (const wert of werte(aussage.text)) {
      if (stellen.some((s) => enthaelt(s, wert))) continue;
      befunde.push(befundZuWert(seite, aussage, belege, wert));
    }
  }
  return befunde;
}

/** Klartext der belegten Stellen einer Aussage; Stellen, die sich nicht lesen lassen, meldet die Regel stellen. */
async function stellenDerAussage(lauf: Laufspeicher, aussage: Aussage, belege: Map<string, Beleg>): Promise<string[]> {
  const stellen: string[] = [];
  for (const label of aussage.labels) {
    const beleg = belege.get(label);
    if (!beleg?.stelle) continue; // meldet fussnoten bzw. stellen
    const text = await klartextDerBelegstelle(lauf, beleg.resource, beleg.stelle);
    if (text !== null) stellen.push(text);
  }
  return stellen;
}

/** Klartext je belegter Stelle und Lauf: die Stelle wird je Aussage wieder gebraucht, der Parse ist teuer. */
const klartextJeLauf = new WeakMap<Laufspeicher, Map<string, string | null>>();

async function klartextDerBelegstelle(lauf: Laufspeicher, resource: string, stelle: string): Promise<string | null> {
  if (!klartextJeLauf.has(lauf)) klartextJeLauf.set(lauf, new Map());
  const zwischen = klartextJeLauf.get(lauf)!;
  const schluessel = [lauf.wurzel, resource, lauf.excelZeilen, stelle].join("\0");
  if (zwischen.has(schluessel)) return zwischen.get(schluessel) ?? null;
  const text = await klartextOhneZwischenspeicher(lauf, resource, stelle);
  zwischen.set(schluessel, text);
  return text;
}

async function klartextOhneZwischenspeicher(
  lauf: Laufspeicher,
  resource: string,
  stelle: string,
): Promise<string | null> {
  try {
    const text = textDerStelle(await ladeStellen(lauf, resource), stelle);
    return text === null ? null : klartext(text);
  } catch {
    return null; // meldet stellen
  }
}

function befundZuWert(seite: Seite, aussage: Aussage, belege: Map<string, Beleg>, wert: Wert): Befund {
  const ids = aussage.labels.join(", ");
  const stellen = aussage.labels
    .map((l) => belege.get(l)?.stelle)
    .filter(Boolean)
    .join(", ");
  return {
    regel: "woertlich",
    datei: seite.datei,
    meldung: `Beleg ${ids}: „${wert.text}“ steht nicht wörtlich in der belegten Stelle (${stellen})`,
  };
}

/** Belegte Aussagen einer Seite in Lesereihenfolge (ohne Fußnotendefinitionen). */
function aussagen(baum: Root): Aussage[] {
  const ergebnis: Aussage[] = [];
  visit(baum, (knoten, _i, eltern) => {
    if (knoten.type === "footnoteDefinition") return "skip";
    if (!BLOECKE.has(knoten.type) || eltern?.type === "footnoteDefinition") return;
    let text = "";
    let letzte: Aussage | null = null;
    const gehe = (k: Nodes) => {
      if (k.type === "footnoteReference") {
        const label = k.label ?? k.identifier;
        if (letzte && text.trim() === "") letzte.labels.push(label);
        else {
          letzte = { text, labels: [label] };
          ergebnis.push(letzte);
        }
        text = "";
      } else if ("value" in k && (k.type === "text" || k.type === "inlineCode")) {
        text += k.value;
      } else if ("children" in k) {
        for (const kind of (k as Parent).children) gehe(kind as Nodes);
      }
    };
    gehe(knoten as Nodes);
    return "skip";
  });
  return ergebnis;
}

type Wert = { text: string; zahl: boolean };

type Zitat = { ganz: string; inhalt: string };

/** Zitate im Text in Lesereihenfolge; Gegenstück zu ZITAT_SCHLUSS, je Öffnungszeichen höchstens ein Durchlauf. */
function zitateIn(text: string): Zitat[] {
  const letzte = new Map<string, number>();
  for (const [auf, zu] of ZITAT_SCHLUSS) letzte.set(auf, Math.max(...[...zu].map((c) => text.lastIndexOf(c))));
  const ergebnis: Zitat[] = [];
  let i = 0;
  while (i < text.length) {
    const auf = text[i] as string;
    const zu = ZITAT_SCHLUSS.get(auf);
    const q = zu !== undefined && i + 1 <= (letzte.get(auf) ?? -1) ? naechstes(text, i + 1, zu) : -1;
    if (q > i + 1) {
      ergebnis.push({ ganz: text.slice(i, q + 1), inhalt: text.slice(i + 1, q) });
      i = q + 1;
    } else i++;
  }
  return ergebnis;
}

function naechstes(text: string, von: number, zeichen: string): number {
  let i = von;
  while (i < text.length && !zeichen.includes(text[i] as string)) i++;
  return i < text.length ? i : -1;
}

function werte(aussage: string): Wert[] {
  const gefunden: Wert[] = [];
  let rest = aussage.replace(MARKENKOPF, " ");
  for (const z of zitateIn(aussage)) {
    const inhalt = normalisiere(z.inhalt);
    if (inhalt) gefunden.push({ text: inhalt, zahl: false });
    rest = rest.replace(z.ganz, " "); // Zahlen in Zitaten prüft schon das Zitat
  }
  for (const z of rest.matchAll(ZAHL)) gefunden.push({ text: z[0], zahl: true });
  return gefunden;
}

function enthaelt(stelle: string, wert: Wert): boolean {
  if (!wert.zahl) {
    if (stelle.includes(wert.text)) return true;
    // Toleranz für Silbentrennung: PDF-/EPUB-Adapter entfernen weiche Bindestriche an
    // Zeilenumbrüchen teils samt Trennstrich („DeploymentMonolith“ statt „Deployment-Monolith“).
    return kompakt(stelle).includes(kompakt(wert.text));
  }
  const maske = wert.text.replace(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`);
  const muster = new RegExp(String.raw`(?<![\d])${maske}(?![\d])`);
  return muster.test(stelle);
}

/** (Weiche) Bindestriche entfernen, damit Silbentrennung den Vergleich nicht stört; Leerraum bleibt. */
function kompakt(text: string): string {
  return text.replace(/[\u00AD-]+/g, "");
}

const parser = unified().use(remarkParse).use(remarkGfm);

/** Markdown einer Stelle als Klartext (ohne Auszeichnung und Maskierung), Leerraum vereinheitlicht. */
function klartext(markdown: string): string {
  const teile: string[] = [];
  visit(parser.parse(markdown), (k) => {
    if (BLOECKE.has(k.type) || k.type === "code") {
      teile.push(toString(k));
      return "skip";
    }
  });
  return normalisiere(teile.join(" "));
}

function normalisiere(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
