// ./brain suche <begriffe> [--max <n>]: einfache Volltextsuche über content/ (JSON), ohne zusätzliche Abhängigkeit.
// Durchsucht Titel, Beschreibung und Text der Inhaltsseiten (nicht Indizes, nicht das Frontmatter sonst).
// Alle Begriffe müssen auf der Seite vorkommen; Gewichtung Titel vor Beschreibung vor Text; deterministisch.
import { Abbruch } from "../abbruch.ts";
import { istInhaltsseite, ladeSeiten, type Seite } from "../wiki/seiten.ts";

const GEWICHT = { titel: 100, beschreibung: 20, text: 1 } as const;
type Feld = keyof typeof GEWICHT;
const FELDER: readonly Feld[] = ["titel", "beschreibung", "text"];
type Treffer = { datei: string; titel: string; punkte: number; felder: Feld[]; stelle: string };
/** Mehr Vorkommen im Text zählen nicht weiter, damit lange Seiten nicht allein durch Länge gewinnen. */
const TEXT_MAXIMUM = 10;
const STELLE_BREITE = 160;
const STANDARD_MAX = 10;

/** Faltet Groß-/Kleinschreibung, Akzente und Umlaute (ä → a, ß → ss); `ursprung[i]` = Position im Original je Zeichen. */
function falte(text: string): { gefaltet: string; ursprung: number[] } {
  let gefaltet = "";
  const ursprung: number[] = [];
  let i = 0;
  for (const zeichen of text) {
    const teil = zeichen.toLowerCase().replace("ß", "ss").normalize("NFD").replace(/\p{M}/gu, "");
    for (const _ of teil) ursprung.push(i);
    gefaltet += teil;
    i += zeichen.length;
  }
  return { gefaltet, ursprung };
}

function zaehle(heuhaufen: string, nadel: string): number {
  let anzahl = 0;
  for (let pos = heuhaufen.indexOf(nadel); pos !== -1; pos = heuhaufen.indexOf(nadel, pos + nadel.length)) anzahl++;
  return anzahl;
}

/** Seitentext ohne Frontmatter. */
function rumpf(seite: Seite): string {
  const kopf = seite.baum.children[0];
  const ende = kopf?.type === "yaml" ? (kopf.position?.end.offset ?? 0) : 0;
  return seite.text.slice(ende);
}

function stelleAus(text: string, begriffe: string[]): string {
  const { gefaltet, ursprung } = falte(text);
  let pos = -1;
  for (const begriff of begriffe) {
    const p = gefaltet.indexOf(begriff);
    if (p !== -1 && (pos === -1 || p < pos)) pos = p;
  }
  if (pos === -1) return "";
  const mitte = ursprung[pos]!;
  // Nur der Absatz mit der Fundstelle, bei Bedarf um die Fundstelle gekürzt.
  const absatzVon = text.lastIndexOf("\n\n", mitte) + 2 > 1 ? text.lastIndexOf("\n\n", mitte) + 2 : 0;
  const absatzBis = text.indexOf("\n\n", mitte);
  const absatz = text.slice(absatzVon, absatzBis === -1 ? text.length : absatzBis);
  const innen = mitte - absatzVon;
  const von = Math.max(0, innen - Math.floor(STELLE_BREITE / 3));
  const ausschnitt = absatz
    .slice(von, von + STELLE_BREITE)
    .replace(/\s+/g, " ")
    .trim();
  return `${von > 0 ? "… " : ""}${ausschnitt}${von + STELLE_BREITE < absatz.length ? " …" : ""}`;
}

/** Optionen und Wörter aus den Argumenten; `--max` nimmt den folgenden Wert, anderes mit `--` ist unbekannt. */
function liesArgumente(argumente: string[]): { max: number; woerter: string[] } {
  let max = STANDARD_MAX;
  const woerter: string[] = [];
  for (let i = 0; i < argumente.length; i++) {
    const a = argumente[i]!;
    if (a === "--max") max = liesMax(argumente[++i]);
    else if (a.startsWith("--")) throw new Abbruch(`Unbekannte Option: ${a}`);
    else woerter.push(a);
  }
  return { max, woerter };
}

function liesMax(wert: string | undefined): number {
  const zahl = Number(wert);
  if (!Number.isInteger(zahl) || zahl < 1) throw new Abbruch("--max erwartet eine ganze Zahl ab 1.");
  return zahl;
}

/** Gefaltete, eindeutige Suchbegriffe; eine Anfrage darf mehrere Wörter enthalten. */
function suchbegriffe(anfrage: string): string[] {
  return [...new Set(falte(anfrage).gefaltet.split(/\s+/).filter(Boolean))];
}

/** Vorkommen je Feld mal Gewicht; im Text zählt höchstens TEXT_MAXIMUM. */
function gewichtet(feld: Feld, vorkommen: number): number {
  return GEWICHT[feld] * (feld === "text" ? Math.min(vorkommen, TEXT_MAXIMUM) : 1);
}

/** Summe der Punkte und die Felder mit mindestens einem Treffer, in fester Reihenfolge. */
function bewerte(felder: Record<Feld, string>, begriffe: string[]): { punkte: number; felder: Feld[] } {
  let punkte = 0;
  const trefferFelder = new Set<Feld>();
  for (const begriff of begriffe) {
    for (const feld of FELDER) {
      const n = zaehle(felder[feld], begriff);
      if (n === 0) continue;
      trefferFelder.add(feld);
      punkte += gewichtet(feld, n);
    }
  }
  return { punkte, felder: FELDER.filter((f) => trefferFelder.has(f)) };
}

/** Text eines Frontmatter-Feldes; Mappings und Listen zählen nicht, sonst fände die Suche „[object Object]“. */
function feldText(wert: unknown): string {
  return typeof wert === "string" || typeof wert === "number" || typeof wert === "boolean" ? String(wert) : "";
}

/** Treffer der Seite, wenn alle Begriffe auf ihr vorkommen; sonst `undefined`. */
function trefferFuer(seite: Seite, begriffe: string[]): Treffer | undefined {
  const titel = feldText(seite.frontmatter?.title);
  const beschreibung = feldText(seite.frontmatter?.description);
  const text = rumpf(seite);
  const felder = {
    titel: falte(titel).gefaltet,
    beschreibung: falte(beschreibung).gefaltet,
    text: falte(text).gefaltet,
  };
  const alles = `${felder.titel}\n${felder.beschreibung}\n${felder.text}`;
  if (!begriffe.every((b) => alles.includes(b))) return undefined;

  const { punkte, felder: trefferFelder } = bewerte(felder, begriffe);
  const stelle = stelleAus(text, begriffe) || stelleAus(beschreibung, begriffe) || beschreibung || titel;
  return { datei: seite.datei, titel, punkte, felder: trefferFelder, stelle };
}

/** Punkte absteigend, bei Gleichstand nach Pfad; so ist die Reihenfolge deterministisch. */
function reihenfolge(a: Treffer, b: Treffer): number {
  return b.punkte - a.punkte || (a.datei < b.datei ? -1 : 1);
}

export function suche(wurzel: string, argumente: string[]): number {
  const { max, woerter } = liesArgumente(argumente);
  const anfrage = woerter.join(" ").trim();
  const begriffe = suchbegriffe(anfrage);
  if (begriffe.length === 0) throw new Abbruch("Suchbegriff fehlt. Aufruf: ./brain suche <begriffe> [--max <n>]");

  const gefunden: Treffer[] = [];
  for (const seite of ladeSeiten(wurzel).filter(istInhaltsseite)) {
    const treffer = trefferFuer(seite, begriffe);
    if (treffer) gefunden.push(treffer);
  }
  gefunden.sort(reihenfolge);

  console.log(JSON.stringify({ anfrage, begriffe, anzahl: gefunden.length, treffer: gefunden.slice(0, max) }, null, 2));
  return 0;
}
