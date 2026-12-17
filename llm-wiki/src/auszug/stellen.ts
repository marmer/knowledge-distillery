// Stellen eines Auszugs: zerlegt den Auszug an den Stellenmarken `[Stelle: <Art> <Nummer>[ – <Titel>]]`
// und liefert den Text einer Stelle samt ihren Unterstellen (Abschnitt 1 umfasst 1.1, 1.2 …).
import { readFileSync } from "node:fs";
import { erzeugeAuszug } from "./erzeugen.ts";
import { type Stellenangabe, formatiereStellenangabe, parseStellenangabe } from "./stellenangabe.ts";
import { FASSUNGEN, absolut } from "../wurzel.ts";

export type Stelle = { kennung: string; titel?: string; text: string };

const MARKE = /^\[Stelle: (.+)\]$/;

/** Ist `resource` eine Fassung im Repo (raw/fassungen/<quelle>/<datei>)? Dann ihre Quellen-Kennung. */
export function quelleDerFassung(resource: string): string | null {
  const teile = resource.replace(/^\/+/, "").split("/");
  const praefix = FASSUNGEN.split("/");
  if (teile.length !== praefix.length + 2 || praefix.some((t, i) => teile[i] !== t)) return null;
  return teile[praefix.length];
}

/**
 * Zwischenspeicher eines Prüflaufs (`./brain pruefen`, `./brain hinweise`): Auszüge je Fassung und Ziel. Er gilt nur
 * für diesen Lauf (Wiki.lauf), damit ein späterer Lauf nach einer Änderung nicht mit alten Stellen arbeitet.
 */
export type Laufspeicher = {
  wurzel: string;
  /** Grenze für „großes Blatt“ von der Ziel-Seite; zielabhängige Adapter (Excel) erzeugen je Grenze einen anderen Auszug */
  excelZeilen: number;
  stellen: Map<string, Promise<Stelle[]>>;
};

export function neuerLaufspeicher(wurzel: string, excelZeilen: number): Laufspeicher {
  return { wurzel, excelZeilen, stellen: new Map() };
}

/**
 * Stellen des Auszugs einer Fassung (erzeugt den Auszug bei Bedarf, je Lauf nur einmal); wirft Abbruch ohne Adapter.
 * Der Schlüssel nennt alle Eingaben des Auszugs: Wurzel, Fassung und Ziel.
 */
export function ladeStellen(lauf: Laufspeicher, resource: string): Promise<Stelle[]> {
  const datei = resource.replace(/^\/+/, "");
  const schluessel = [lauf.wurzel, datei, lauf.excelZeilen].join("\0");
  let stellen = lauf.stellen.get(schluessel);
  if (!stellen) {
    stellen = (async () => {
      const auszug = await erzeugeAuszug(lauf.wurzel, quelleDerFassung(datei)!, datei, lauf.excelZeilen);
      return zerlege(readFileSync(absolut(lauf.wurzel, auszug), "utf8"));
    })();
    lauf.stellen.set(schluessel, stellen);
  }
  return stellen;
}

export function zerlege(auszug: string): Stelle[] {
  const stellen: Stelle[] = [];
  for (const zeile of auszug.split("\n")) {
    const marke = MARKE.exec(zeile);
    const letzte = stellen.at(-1);
    if (marke) {
      stellen.push({ ...parseStellenangabe(marke[1]), text: "" });
    } else if (letzte) {
      letzte.text += zeile + "\n";
    }
  }
  return stellen;
}

/**
 * Text der Stelle `angabe` (wie im Feld stelle: `Abschnitt 1.2` oder `Abschnitt 1.2 – Titel`),
 * einschließlich Unterstellen; null, wenn der Auszug sie nicht enthält.
 */
export function textDerStelle(stellen: Stelle[], angabe: string): string | null {
  const auswahl = stelleMitUnterstellen(stellen, angabe);
  return auswahl ? auswahl.map((s) => s.text).join("\n") : null;
}

/** Die Stelle `angabe` und ihre Unterstellen in Auszugsreihenfolge; null, wenn es sie nicht gibt. */
export function stelleMitUnterstellen(stellen: Stelle[], angabe: string): Stelle[] | null {
  const gesucht = loeseAlteBlattStelle(stellen, parseStellenangabe(angabe));
  const passt = (s: Stelle) => meintStelle(gesucht, s);
  // Excel: `Blatt <Name>` umfasst bei einem großen Blatt alle seine Zeilenbereiche.
  const bereich = (s: Stelle) => s.kennung.startsWith(`${gesucht.kennung}, Zeilen `);
  if (!stellen.some(passt) && !stellen.some(bereich)) return null;
  return stellen.filter(
    (s) =>
      passt(s) ||
      bereich(s) ||
      s.kennung.startsWith(`${gesucht.kennung}.`) ||
      s.kennung.startsWith(`${gesucht.kennung} / `),
  );
}

/** Nur die Stelle `angabe` selbst (bei einem großen Excel-Blatt ihre Zeilenbereiche), ohne Unterstellen; null, wenn es sie nicht gibt. */
export function stelleOhneUnterstellen(stellen: Stelle[], angabe: string): Stelle[] | null {
  const auswahl = stelleMitUnterstellen(stellen, angabe);
  if (!auswahl) return null;
  const kennung = auswahl[0].kennung;
  const blatt = blattDesBereichs(kennung) ?? kennung;
  return auswahl.filter((s) => s.kennung === kennung || blattDesBereichs(s.kennung) === blatt);
}

/**
 * Die Stelle, die `angabe` meint (bei einem großen Excel-Blatt der erste Zeilenbereich); null, wenn es sie nicht gibt.
 */
export function ersteStelle(stellen: Stelle[], angabe: string): Stelle | null {
  return stelleMitUnterstellen(stellen, angabe)?.[0] ?? null;
}

/**
 * Alte Excel-Stellenform (`Blatt 2`, `Blatt 2 – Name`, Blattnummer statt Blattname) → Stelle des n-ten Blatts im
 * Auszug, damit Belege auf ältere Fassungen gültig bleiben. Gibt es die Angabe so im Auszug, bleibt sie unverändert.
 */
function loeseAlteBlattStelle(stellen: Stelle[], angabe: Stellenangabe): Stellenangabe {
  const nummer = /^Blatt (\d+)$/.exec(angabe.kennung)?.[1];
  if (!nummer || stellen.some((s) => meintStelle(angabe, s))) return angabe;
  const namen = [
    ...new Set(stellen.filter((s) => s.kennung.startsWith("Blatt ")).map((s) => s.kennung.replace(BEREICH, ""))),
  ];
  const name = namen[Number(nummer) - 1];
  return name ? { kennung: name } : angabe;
}

const BEREICH = /, Zeilen \d+–\d+$/;

/** Kennung der Stelle eines Zeilenbereichs → Name des Blatts (`Blatt K, Zeilen 1–3` → `Blatt K`); sonst null. */
export function blattDesBereichs(kennung: string): string | null {
  return BEREICH.test(kennung) ? kennung.replace(BEREICH, "") : null;
}

/** Alle Stellen des Blatts `blatt` (`Blatt K`): das ganze Blatt oder seine Zeilenbereiche. */
export function stellenDesBlatts(stellen: Stelle[], blatt: string): Stelle[] {
  return stellen.filter((s) => s.kennung === blatt || s.kennung.startsWith(`${blatt}, Zeilen `));
}

/** Nennt die Angabe diese Stelle? Ohne Titel genügt die Kennung. */
export function meintStelle(angabe: Stellenangabe, stelle: Stelle): boolean {
  return stelle.kennung === angabe.kennung && (angabe.titel === undefined || stelle.titel === angabe.titel);
}

/** Stellenmarke einer Stelle, wie sie im Auszug steht. */
export function markeVon(stelle: Stelle): string {
  return `[Stelle: ${marke(stelle)}]`;
}

/** Stellenangabe einer Stelle: Kennung, mit Titel falls vorhanden. */
export function marke(stelle: Stelle): string {
  return formatiereStellenangabe(stelle);
}
