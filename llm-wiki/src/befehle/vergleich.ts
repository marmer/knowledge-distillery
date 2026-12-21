// ./brain vergleich <quelle> | <alte-fassung> <neue-fassung>: Unterschied zwischen den Auszügen
// zweier Fassungen einer Quelle (Stellen hinzugefügt, entfernt, geändert) als JSON.
// Ohne Fassungen vergleicht es die beiden neuesten Fassungen der Quelle.
import { Abbruch } from "../abbruch.ts";
import {
  type Laufspeicher,
  type Stelle,
  blattDesBereichs,
  ersteStelle,
  ladeStellen,
  neuerLaufspeicher,
  stellenDesBlatts,
  marke,
  quelleDerFassung,
} from "../auszug/stellen.ts";
import { parseStellenangabe } from "../auszug/stellenangabe.ts";
import { belegeAufFassungen } from "../wiki/belege.ts";
import { type Fassung, type Quelle, type Register, fassungZuDatei, ladeRegister } from "../quellen/register.ts";
import { excelZeilen } from "../wiki/excel-zeilen.ts";
import { istInhaltsseite, ladeSeiten } from "../wiki/seiten.ts";

/** Status einer Stelle im Vergleich (das Schema beschreibt jeden). */
export const STELLEN_STATUS = ["geändert", "umsortiert", "verschoben", "hinzugefügt", "entfernt"] as const;
/** Status eines Belegs auf eine ältere Fassung. */
export const BELEG_STATUS = ["unverändert", "verschoben", "geändert", "entfernt"] as const;

type StellenUnterschied = {
  /** Stelle in der neuen Fassung (bei „entfernt“: in der alten) */
  stelle: string;
  status: (typeof STELLEN_STATUS)[number];
  /** Stelle in der alten Fassung, falls sie anders hieß */
  vorher?: string;
  entfernt: string[];
  hinzugefuegt: string[];
};

export async function vergleich(wurzel: string, argumente: string[]): Promise<number> {
  const register = ladeRegister(wurzel);
  const { quelle, alt, neu } = waehle(register, argumente);
  const lauf = neuerLaufspeicher(wurzel, excelZeilen(ladeSeiten(wurzel)));
  const [alte, neue] = await Promise.all([ladeStellen(lauf, alt.datei), ladeStellen(lauf, neu.datei)]);
  const { paare, entfernt } = paareStellen(alte, neue);

  const { stellen, unveraendert } = stellenUnterschiede(neue, paare);
  for (const a of entfernt)
    stellen.push({ stelle: marke(a), status: "entfernt", entfernt: zeilen(a), hinzugefuegt: [] });

  const seiten = await betroffeneSeiten(wurzel, register, lauf, quelle, neu, neue);
  console.log(
    JSON.stringify(
      { quelle: quelle.id, vorige: alt.datei, fassung: neu.datei, unveraendert, stellen, seiten },
      null,
      2,
    ),
  );
  return 0;
}

/**
 * Unterschiede der neuen Stellen zu ihren Paaren in der alten Fassung, dazu die neu hinzugekommenen Stellen.
 * Eine unveränderte Stelle erscheint nicht, sie zählt nur.
 */
function stellenUnterschiede(
  neue: Stelle[],
  paare: Map<Stelle, Stelle>,
): { stellen: StellenUnterschied[]; unveraendert: number } {
  const stellen: StellenUnterschied[] = [];
  let unveraendert = 0;
  for (const n of neue) {
    const a = paare.get(n);
    if (!a) {
      stellen.push({ stelle: marke(n), status: "hinzugefügt", entfernt: [], hinzugefuegt: zeilen(n) });
      continue;
    }
    const unterschied = unterschiedZuPaar(a, n);
    if (unterschied) stellen.push(unterschied);
    else unveraendert++;
  }
  return { stellen, unveraendert };
}

/** Unterschied einer neuen Stelle zu ihrem Paar; null, wenn Inhalt und Marke gleich sind. */
function unterschiedZuPaar(a: Stelle, n: Stelle): StellenUnterschied | null {
  const d = zeilenUnterschied(a, n);
  const gleich = d.entfernt.length === 0 && d.hinzugefuegt.length === 0;
  const vorher: { vorher?: string } = marke(a) !== marke(n) ? { vorher: marke(a) } : {};
  if (gleich && !vorher.vorher) return null;
  // Nur die Reihenfolge der Zeilen geändert (z. B. eine neu sortierte Tabelle): kein inhaltlicher Unterschied.
  if (!gleich && sortiert(zeilen(a)) === sortiert(zeilen(n)))
    return { stelle: marke(n), status: "umsortiert", ...vorher, entfernt: [], hinzugefuegt: [] };
  return { stelle: marke(n), status: gleich ? "verschoben" : "geändert", ...vorher, ...d };
}

type BelegStatus = {
  id: string;
  resource: string;
  stelle: string;
  status: (typeof BELEG_STATUS)[number];
  neueStelle?: string;
};

type BelegErgebnis = Pick<BelegStatus, "status" | "neueStelle">;

/**
 * Alle Seiten mit Belegen auf eine ältere Fassung der Quelle. Je Beleg: Trägt die neue Fassung dieselbe
 * Stelle unverändert (unverändert), unter anderer Nummer (verschoben, mit neueStelle), geändert oder gar nicht
 * mehr (entfernt)? Eine Seite ist betroffen, sobald ein Beleg geändert oder entfernt ist; unveränderte und verschobene
 * Belege auf die alte Fassung bleiben gültig (Fassungen sind unveränderlich).
 */
async function betroffeneSeiten(
  wurzel: string,
  register: Register,
  lauf: Laufspeicher,
  quelle: Quelle,
  neu: Fassung,
  neue: Stelle[],
) {
  const ergebnis: { seite: string; betroffen: boolean; belege: BelegStatus[] }[] = [];
  for (const seite of ladeSeiten(wurzel).filter(istInhaltsseite)) {
    const belege: BelegStatus[] = [];
    for (const b of belegeAufFassungen(wurzel, register, seite.frontmatter?.sources)) {
      const resource = b.resource.replace(/^\/+/, "");
      if (quelleDerFassung(resource) !== quelle.id || resource === neu.datei || !b.stelle) continue;
      belege.push({ id: b.id, resource, stelle: b.stelle, ...(await belegStatus(lauf, resource, b.stelle, neue)) });
    }
    if (belege.length)
      ergebnis.push({
        seite: seite.datei,
        betroffen: belege.some((b) => b.status === "geändert" || b.status === "entfernt"),
        belege,
      });
  }
  return ergebnis;
}

async function belegStatus(
  lauf: Laufspeicher,
  resource: string,
  angabe: string,
  neue: Stelle[],
): Promise<BelegErgebnis> {
  const alte = await ladeStellen(lauf, resource);
  const gesucht = parseStellenangabe(angabe);
  const gemeint = ersteStelle(alte, angabe);
  // `Blatt X` (oder alt `Blatt <n>`) auf ein großes Blatt meint alle seine Zeilenbereiche, nicht nur den ersten.
  const blatt = gemeint && !blattDesBereichs(gesucht.kennung) ? blattDesBereichs(gemeint.kennung) : null;
  if (blatt) return blattStatus(alte, neue, angabe, blatt);
  const ziel = gemeint && [...paareStellen(alte, neue).paare].find(([, a]) => a === gemeint)?.[0];
  if (!ziel) return { status: "entfernt" };
  const neueStelle = gesucht.titel !== undefined ? marke(ziel) : ziel.kennung;
  return belegErgebnis(inhalt(alte, gemeint) === inhalt(neue, ziel), neueStelle, angabe);
}

/** Status eines Belegs auf ein großes Blatt: entfernt, sobald kein Zeilenbereich mehr da ist, sonst nach dem Inhalt aller Bereiche. */
function blattStatus(alte: Stelle[], neue: Stelle[], angabe: string, blatt: string): BelegErgebnis {
  const neuesBlatt = stellenDesBlatts(neue, blatt);
  if (!neuesBlatt.length) return { status: "entfernt" };
  const gleich = blattInhalt(stellenDesBlatts(alte, blatt)) === blattInhalt(neuesBlatt);
  return belegErgebnis(gleich, blatt, angabe);
}

/**
 * Status eines Belegs aus dem Inhaltsvergleich und der neuen Stelle. `neueStelle` steht nur, wenn sie anders heißt
 * als die Angabe im Beleg.
 */
function belegErgebnis(gleich: boolean, neueStelle: string, angabe: string): BelegErgebnis {
  if (neueStelle === angabe) return { status: gleich ? "unverändert" : "geändert" };
  return { status: gleich ? "verschoben" : "geändert", neueStelle };
}

/**
 * Inhalt der Stelle samt Unterstellen als sortierte Zeilen, ohne die eigene Überschrift: Umbenennen und Umsortieren
 * ändern den Inhalt nicht.
 */
function inhalt(stellen: Stelle[], stelle: Stelle): string {
  const unter = stellen.filter(
    (s) => s.kennung.startsWith(`${stelle.kennung}.`) || s.kennung.startsWith(`${stelle.kennung} / `),
  );
  return sortiert([stelle, ...unter].flatMap(zeilen));
}

/** Zeilen aller Bereiche eines Blatts, sortiert und ohne die je Bereich wiederholte Kopfzeile doppelt zu zählen. */
function blattInhalt(bereiche: Stelle[]): string {
  return sortiert([...new Set(bereiche.flatMap(zeilen))]);
}

function sortiert(zeilen: string[]): string {
  return [...zeilen].sort((a, b) => a.localeCompare(b)).join("\n");
}

function waehle(register: Register, argumente: string[]): { quelle: Quelle; alt: Fassung; neu: Fassung } {
  if (argumente.length === 1) {
    const quelle = register.quellen.find((q) => q.id === argumente[0]);
    if (!quelle) throw new Abbruch(`Unbekannte Quelle: ${argumente[0]}. Zuerst ./brain fassungen aufrufen.`);
    if (quelle.fassungen.length < 2)
      throw new Abbruch(`Quelle ${quelle.id} hat nur eine Fassung; nichts zu vergleichen.`);
    return { quelle, alt: quelle.fassungen.at(-2)!, neu: quelle.fassungen.at(-1)! };
  }
  if (argumente.length === 2) {
    // Eine Fassungs-Datei gehört genau einer Quelle (raw/fassungen/<id>/…): beide Treffer müssen dieselbe Quelle sein.
    const altGefunden = fassungZuDatei(register, argumente[0]);
    const neuGefunden = fassungZuDatei(register, argumente[1]);
    if (altGefunden && neuGefunden && altGefunden.quelle === neuGefunden.quelle) {
      return { quelle: altGefunden.quelle, alt: altGefunden.fassung, neu: neuGefunden.fassung };
    }
    throw new Abbruch(`Keine Quelle mit beiden Fassungen: ${argumente.join(" ")}`);
  }
  throw new Abbruch("Aufruf: ./brain vergleich <quelle> | <alte-fassung> <neue-fassung>");
}

/** Nicht leere Zeilen der Stelle ohne ihre eigene Überschrift (die steht schon in der Marke), Leerraum vereinheitlicht. */
function zeilen(s: Stelle): string[] {
  return s.text
    .split("\n")
    .map((z) => z.replace(/\s+/g, " ").trim())
    .filter((z) => z && !(s.titel && /^#{1,6} /.test(z) && z.replace(/^#+ /, "") === s.titel));
}

/**
 * Ordnet die Stellen der neuen Fassung denen der alten zu: zuerst gleiche Marke, dann gleicher Titel, dann gleicher Text
 * (umbenannt und umnummeriert), dann gleiche Kennung mit mindestens einer gemeinsamen Zeile (umbenannt).
 */
export function paareStellen(alte: Stelle[], neue: Stelle[]) {
  const paare = new Map<Stelle, Stelle>();
  const frei = new Set(alte);
  const versuche = (passt: (a: Stelle, n: Stelle) => boolean) => {
    for (const n of neue) {
      if (paare.has(n)) continue;
      const a = [...frei].find((x) => passt(x, n));
      if (a) {
        paare.set(n, a);
        frei.delete(a);
      }
    }
  };
  versuche((a, n) => marke(a) === marke(n));
  versuche((a, n) => !!n.titel && a.titel === n.titel);
  versuche((a, n) => zeilen(n).length > 0 && zeilen(a).join("\n") === zeilen(n).join("\n"));
  versuche((a, n) => {
    if (a.kennung !== n.kennung) return false;
    const z = new Set(zeilen(a));
    return zeilen(n).some((x) => z.has(x));
  });
  return { paare, entfernt: [...frei], hinzugefuegt: neue.filter((n) => !paare.has(n)) };
}

/** Zeilenweiser Unterschied (längste gemeinsame Teilfolge). */
function zeilenUnterschied(alt: Stelle, neu: Stelle): { entfernt: string[]; hinzugefuegt: string[] } {
  const a = zeilen(alt);
  const b = zeilen(neu);
  const l: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      l[i][j] = a[i] === b[j] ? l[i + 1][j + 1] + 1 : Math.max(l[i + 1][j], l[i][j + 1]);
  const entfernt: string[] = [];
  const hinzugefuegt: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (l[i + 1][j] >= l[i][j + 1]) entfernt.push(a[i++]);
    else hinzugefuegt.push(b[j++]);
  }
  return { entfernt: [...entfernt, ...a.slice(i)], hinzugefuegt: [...hinzugefuegt, ...b.slice(j)] };
}
