// ./brain suche <begriffe> [--max <n>]: einfache Volltextsuche über content/ (JSON), ohne zusätzliche Abhängigkeit.
// Durchsucht Titel, Beschreibung und Text der Inhaltsseiten (nicht Indizes, nicht das Frontmatter sonst).
// Alle Begriffe müssen auf der Seite vorkommen; Gewichtung Titel vor Beschreibung vor Text; deterministisch.
import { Abbruch } from "../abbruch.ts";
import { istInhaltsseite, ladeSeiten, type Seite } from "../wiki/seiten.ts";

const GEWICHT = { titel: 100, beschreibung: 20, text: 1 } as const;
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

export function suche(wurzel: string, argumente: string[]): number {
  let max = STANDARD_MAX;
  const woerter: string[] = [];
  for (let i = 0; i < argumente.length; i++) {
    const a = argumente[i]!;
    if (a === "--max") {
      const wert = Number(argumente[++i]);
      if (!Number.isInteger(wert) || wert < 1) throw new Abbruch("--max erwartet eine ganze Zahl ab 1.");
      max = wert;
    } else if (a.startsWith("--")) throw new Abbruch(`Unbekannte Option: ${a}`);
    else woerter.push(a);
  }
  const anfrage = woerter.join(" ").trim();
  const begriffe = [...new Set(falte(anfrage).gefaltet.split(/\s+/).filter(Boolean))];
  if (begriffe.length === 0) throw new Abbruch("Suchbegriff fehlt. Aufruf: ./brain suche <begriffe> [--max <n>]");

  const gefunden = [];
  for (const seite of ladeSeiten(wurzel).filter(istInhaltsseite)) {
    const titel = String(seite.frontmatter?.title ?? "");
    const beschreibung = String(seite.frontmatter?.description ?? "");
    const text = rumpf(seite);
    const felder = {
      titel: falte(titel).gefaltet,
      beschreibung: falte(beschreibung).gefaltet,
      text: falte(text).gefaltet,
    };
    const alles = `${felder.titel}\n${felder.beschreibung}\n${felder.text}`;
    if (!begriffe.every((b) => alles.includes(b))) continue;

    let punkte = 0;
    const trefferFelder = new Set<keyof typeof felder>();
    for (const b of begriffe) {
      for (const feld of ["titel", "beschreibung", "text"] as const) {
        const n = zaehle(felder[feld], b);
        if (n === 0) continue;
        trefferFelder.add(feld);
        punkte += GEWICHT[feld] * (feld === "text" ? Math.min(n, TEXT_MAXIMUM) : 1);
      }
    }
    const stelle = stelleAus(text, begriffe) || stelleAus(beschreibung, begriffe) || beschreibung || titel;
    gefunden.push({
      datei: seite.datei,
      titel,
      punkte,
      felder: (["titel", "beschreibung", "text"] as const).filter((f) => trefferFelder.has(f)),
      stelle,
    });
  }
  gefunden.sort((a, b) => b.punkte - a.punkte || (a.datei < b.datei ? -1 : 1));

  console.log(JSON.stringify({ anfrage, begriffe, anzahl: gefunden.length, treffer: gefunden.slice(0, max) }, null, 2));
  return 0;
}
