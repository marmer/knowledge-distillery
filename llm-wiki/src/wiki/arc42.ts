// Bereich arc42 (Schema, „Bereich arc42“): zwölf Kapitel als Kapitel-Baum unter content/arc42/,
// Seitentyp `arc42` mit Pflichtfeld kapitel (felder.ts). Die Kapitelliste ist projektneutral und
// steht hier, nicht im Wiki; der erste Aufruf des arc42-Skills legt sie als leere Ordner an (legeArc42An),
// `aufbereiten` leitet daraus die Übersicht ab. Der Bereich gilt als eingerichtet, sobald der Ordner
// content/arc42/ existiert; ohne ihn laufen keine arc42-Prüfungen.
import { existsSync, mkdirSync } from "node:fs";
import { felder } from "../felder.ts";
import { CONTENT, absolut } from "../wurzel.ts";
import { abdeckung, belegeinheiten } from "./belegeinheiten.ts";
import { istInhaltsseite, seitentyp, type Seite } from "./seiten.ts";
import { zeitwert } from "./zeit.ts";

/** Ordner des Bereichs, relativ zu content/. */
export const ARC42_BEREICH = "arc42";
export const ARC42_TYP = "arc42";

export type Kapitel = { nr: number; ordner: string; titel: string };

/** Deutsche Kapitelnamen; Ordner `NN-<name>` in Kleinbuchstaben mit `-`. */
export const KAPITEL: readonly Kapitel[] = [
  [1, "einfuehrung-und-ziele", "Einführung und Ziele"],
  [2, "randbedingungen", "Randbedingungen"],
  [3, "kontextabgrenzung", "Kontextabgrenzung"],
  [4, "loesungsstrategie", "Lösungsstrategie"],
  [5, "bausteinsicht", "Bausteinsicht"],
  [6, "laufzeitsicht", "Laufzeitsicht"],
  [7, "verteilungssicht", "Verteilungssicht"],
  [8, "querschnittliche-konzepte", "Querschnittliche Konzepte"],
  [9, "architekturentscheidungen", "Architekturentscheidungen"],
  [10, "qualitaetsanforderungen", "Qualitätsanforderungen"],
  [11, "risiken-und-technische-schulden", "Risiken und technische Schulden"],
  [12, "glossar", "Glossar"],
].map(([nr, name, titel]) => ({
  nr: nr as number,
  ordner: `${String(nr).padStart(2, "0")}-${name}`,
  titel: titel as string,
}));

/** Ist der Bereich in diesem Wiki eingerichtet (Ordner content/arc42/ vorhanden)? */
export function hatArc42(wurzel: string): boolean {
  return existsSync(absolut(wurzel, `${CONTENT}/${ARC42_BEREICH}`));
}

/** Ordner relativ zu content/: `arc42` und je Kapitel `arc42/NN-<name>`. */
export function arc42Ordner(): string[] {
  return [ARC42_BEREICH, ...KAPITEL.map((k) => `${ARC42_BEREICH}/${k.ordner}`)];
}

/** Legt den Bereich mit allen Kapitelordnern an (wiederholbar; vorhandene Ordner und Seiten bleiben). */
export function legeArc42An(wurzel: string): void {
  for (const ordner of arc42Ordner()) mkdirSync(absolut(wurzel, `${CONTENT}/${ordner}`), { recursive: true });
}

/** Kapitel zu einem Ordner relativ zu content/ (genau der Kapitelordner), sonst undefined. */
export function kapitelZuOrdner(ordner: string): Kapitel | undefined {
  return KAPITEL.find((k) => ordner === `${ARC42_BEREICH}/${k.ordner}`);
}

/** Kapitelnummer aus dem Feld, wenn sie eine ganze Zahl 1–12 ist. */
export function kapitelNummer(seite: Seite): number | undefined {
  const wert = seite.frontmatter?.[felder.kapitel];
  return Number.isInteger(wert) && KAPITEL.some((k) => k.nr === wert) ? (wert as number) : undefined;
}

export function istArc42Seite(seite: Seite): boolean {
  return istInhaltsseite(seite) && seitentyp(seite) === ARC42_TYP;
}

/** Seite liegt (auch in Unterordnern) im Bereich arc42. */
export function liegtImBereich(seite: Seite): boolean {
  return seite.ordner === ARC42_BEREICH || seite.ordner.startsWith(`${ARC42_BEREICH}/`);
}

/** Kapitelordner, in dem die Seite liegt (auch in Unterordnern), sonst undefined. */
export function kapitelDerAblage(seite: Seite): Kapitel | undefined {
  return KAPITEL.find((k) => {
    const ordner = `${ARC42_BEREICH}/${k.ordner}`;
    return seite.ordner === ordner || seite.ordner.startsWith(`${ordner}/`);
  });
}

export const DECKUNG_STAENDE = ["belegt", "dünn", "leer"] as const;
export type DeckungsStand = (typeof DECKUNG_STAENDE)[number];

/** Deckungsurteil eines Kapitels (Frontmatter einer Kapitelseite): Stand, Lücken, Zeitpunkt (ms) und Seite. */
export type Urteil = { stand: DeckungsStand; luecken: string[]; at: number; datei: string };

/** Urteil der Seite: undefined ohne Feld, Text mit der Begründung, wenn das Feld ungültig ist. */
export function urteilDerSeite(seite: Seite): Urteil | string | undefined {
  const feld = seite.frontmatter?.[felder.deckung];
  if (feld === undefined) return undefined;
  if (typeof feld !== "object" || feld === null || Array.isArray(feld)) {
    return `${felder.deckung} muss stand, luecken und at enthalten`;
  }
  const f = feld as Record<string, unknown>;
  const stand = DECKUNG_STAENDE.find((s) => s === f.stand);
  if (!stand) return `${felder.deckung}.stand muss ${DECKUNG_STAENDE.join(", ")} sein`;
  const luecken = f.luecken ?? [];
  if (!Array.isArray(luecken) || luecken.some((l) => typeof l !== "string")) {
    return `${felder.deckung}.luecken muss eine Liste von Texten sein`;
  }
  const at = zeitwert(f.at);
  if (Number.isNaN(at)) return `${felder.deckung}.at fehlt oder ist kein Zeitpunkt (ISO 8601)`;
  return { stand, luecken: luecken as string[], at, datei: seite.datei };
}

/** Gültiges Urteil des Kapitels (bei mehreren das jüngste) und die Seiten, die nach ihm erzeugt wurden. */
export function kapitelUrteil(seiten: Seite[], kapitel: Kapitel): { urteil: Urteil; neuere: Seite[] } | undefined {
  const deren = seiten.filter((s) => istInhaltsseite(s) && kapitelDerAblage(s) === kapitel);
  const urteile = deren.map(urteilDerSeite).filter((u): u is Urteil => typeof u === "object");
  const urteil = urteile.toSorted((a, b) => b.at - a.at)[0];
  if (!urteil) return undefined;
  const erzeugt = (s: Seite) => zeitwert((s.frontmatter?.generated as Record<string, unknown> | undefined)?.at);
  return { urteil, neuere: deren.filter((s) => erzeugt(s) > urteil.at) };
}

/** Stand-Zelle der Übersicht: Urteil mit Lücken und Veraltet-Marke, sonst `leer` bzw. `nicht leer`. */
export function standText(seiten: Seite[], kapitel: Kapitel, anzahlSeiten: number): string {
  if (anzahlSeiten === 0) return "leer";
  const u = kapitelUrteil(seiten, kapitel);
  if (!u) return "nicht leer";
  const teile: string[] = [];
  const n = u.urteil.luecken.length;
  if (n > 0) teile.push(`${n} ${n === 1 ? "Lücke" : "Lücken"}`);
  if (u.neuere.length > 0) teile.push("veraltet");
  return teile.length ? `${u.urteil.stand} (${teile.join(", ")})` : u.urteil.stand;
}

export type KapitelZahlen = { seiten: number; einheiten: number; belegt: number };

/** Zählt je Kapitel die Inhaltsseiten im Kapitelordner und ihre Belegeinheiten. */
export function kapitelZahlen(seiten: Seite[], kapitel: Kapitel): KapitelZahlen {
  const zahlen = { seiten: 0, einheiten: 0, belegt: 0 };
  for (const seite of seiten.filter((s) => istInhaltsseite(s) && kapitelDerAblage(s) === kapitel)) {
    const a = abdeckung(belegeinheiten(seite));
    zahlen.seiten += 1;
    zahlen.einheiten += a.einheiten;
    zahlen.belegt += a.belegt;
  }
  return zahlen;
}

export type KapitelDeckung = {
  nr: number;
  titel: string;
  stand: DeckungsStand | "nicht beurteilt";
  seiten: number;
  luecken: string[];
  veraltet: boolean;
};

export type GesamtDeckung = {
  kapitel: number;
  belegt: number;
  duenn: number;
  leer: number;
  nichtBeurteilt: number;
  veraltet: number;
  anteilBelegt: number;
};

/** Deckung je Kapitel (Seiten ohne Urteil: `nicht beurteilt`, ohne Seiten: `leer`) und gesamt. */
export function deckungKennzahlen(seiten: Seite[]): { kapitel: KapitelDeckung[]; gesamt: GesamtDeckung } {
  const kapitel = KAPITEL.map((k): KapitelDeckung => {
    const anzahl = kapitelZahlen(seiten, k).seiten;
    const u = kapitelUrteil(seiten, k);
    const ohneUrteil = anzahl === 0 ? "leer" : "nicht beurteilt";
    const stand = u ? u.urteil.stand : ohneUrteil;
    return {
      nr: k.nr,
      titel: k.titel,
      stand,
      seiten: anzahl,
      luecken: u ? u.urteil.luecken : [],
      veraltet: (u?.neuere.length ?? 0) > 0,
    };
  });
  const zaehle = (stand: KapitelDeckung["stand"]) => kapitel.filter((k) => k.stand === stand).length;
  const belegt = zaehle("belegt");
  return {
    kapitel,
    gesamt: {
      kapitel: kapitel.length,
      belegt,
      duenn: zaehle("dünn"),
      leer: zaehle("leer"),
      nichtBeurteilt: zaehle("nicht beurteilt"),
      veraltet: kapitel.filter((k) => k.veraltet).length,
      anteilBelegt: Math.round((belegt / kapitel.length) * 100) / 100,
    },
  };
}

const LUECKE_MAX = 120;

/** Lückentext der Übersicht: Lücken des Urteils, kurz, ohne Tabellentrenner. */
function lueckenText(seiten: Seite[], kapitel: Kapitel): string {
  const text = (kapitelUrteil(seiten, kapitel)?.urteil.luecken ?? [])
    .join("; ")
    .replace(/\s+/g, " ")
    .replaceAll("|", "/");
  return text.length > LUECKE_MAX ? `${text.slice(0, LUECKE_MAX - 1).trimEnd()}…` : text;
}

/** Inhalt der Übersicht (Rumpf ohne Frontmatter): Tabelle der Kapitel mit Seiten, Belegeinheiten, Stand und Lücken. */
export function uebersichtsTabelle(seiten: Seite[]): string {
  const zeilen = KAPITEL.map((k) => {
    const z = kapitelZahlen(seiten, k);
    const belege = z.einheiten === 0 ? "0" : `${z.belegt} von ${z.einheiten}`;
    const link = `[${k.titel}](/${ARC42_BEREICH}/${k.ordner}/index.md)`;
    return `| ${k.nr} | ${link} | ${z.seiten} | ${belege} | ${standText(seiten, k, z.seiten)} | ${lueckenText(seiten, k)} |`;
  });
  return ["| Kap. | Kapitel | Seiten | Belegeinheiten | Stand | Lücke |", "|---|---|---|---|---|---|", ...zeilen].join(
    "\n",
  );
}
