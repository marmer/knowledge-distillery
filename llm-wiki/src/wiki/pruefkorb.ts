// Widerspruchsmarken und Prüfkorb (ADR 0004). Eine Marke ist ein Callout direkt nach der Aussage:
//   > [!widerspruch] W-<nr> Kurztitel   bzw.   > [!unbelegt] U-<nr> Kurztitel
//   > Text (Widerspruch mit Belegen auf beide Stellen; bei unbelegt: Aussage und Grund)
// Die Kennung (W-<nr> / U-<nr>) vergibt ./brain marken-kennung und verweist im Markenregister
// (raw/markenregister.json); Marken gleicher Kennung gehören zusammen. `aufbereiten` (schreibt)
// und die Regel `pruefkorb-aktuell` (vergleicht) nutzen dieselbe Berechnung.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Blockquote } from "mdast";
import { stringify } from "yaml";
import { visit } from "unist-util-visit";
import { CONTENT, absolut } from "../wurzel.ts";
import { type Seite, istInhaltsseite, ladeSeite, ladeSeiten } from "./seiten.ts";
import { zeitText } from "./zeit.ts";

export const PRUEFKORB = `${CONTENT}/pruefkorb.md`;
/** Markenregister: die höchste vergebene Nummer je Art; schreibt nur ./brain marken-kennung. */
export const MARKENREGISTER = "raw/markenregister.json";

/** Arten der Marke → Überschrift im Prüfkorb (Reihenfolge = Reihenfolge im Prüfkorb). */
export const ARTEN = { widerspruch: "Widersprüche", unbelegt: "Nicht belegt" } as const;
export type Art = keyof typeof ARTEN;

/** Art der Marke → Buchstabe ihrer Kennung (`W-<nr>` / `U-<nr>`); nutzen `naechsteKennung` und die Regel `marken-kennung`. */
export const PRUEFZEICHEN = { widerspruch: "W", unbelegt: "U" } as const;

export type Marke = { art: Art; seite: Seite; kennung: string | null; titel: string; text: string };

// Der Leerraum vor dem Titel steht nicht im Muster; einzeilig() schneidet ihn ohnehin ab.
const KOPFZEILE = /^\[!(widerspruch|unbelegt)\][+-]?(.*)$/i;
/** Die feste Kennung hinter dem Callout-Typ: W-<nr> (widerspruch), U-<nr> (unbelegt). */
const KENNUNG = /^([WU])-(\d+)(?![\w-])[ \t:]*/;
/** Quartz zeigt nur den Titel; er beginnt deshalb mit der Art. Im Prüfkorb steht die Art schon als Überschrift. */
const TITELPRAEFIX = /^(widerspruch|nicht belegt)\s*:\s*/i;

const HINWEIS =
  "<!-- Erzeugt von ./brain aufbereiten aus den Marken > [!widerspruch] und > [!unbelegt] der Seiten. Nie von Hand bearbeiten: eine Marke verschwindet, wenn sie auf ihrer Seite entfernt wird. -->";

/** Alle Marken einer Seite in Lesereihenfolge. */
export function markenDerSeite(seite: Seite): Marke[] {
  const marken: Marke[] = [];
  visit(seite.baum, "blockquote", (zitat: Blockquote) => {
    const start = zitat.position?.start.offset;
    const ende = zitat.position?.end.offset;
    if (start === undefined || ende === undefined) return;
    const zeilen = seite.text
      .slice(start, ende)
      .split("\n")
      .map((z) => z.replace(/^\s*>[ \t]?/, ""));
    const kopf = KOPFZEILE.exec(zeilen[0]?.trim() ?? "");
    if (!kopf) return;
    const rest = einzeilig(kopf[2]);
    const kennung = KENNUNG.exec(rest);
    marken.push({
      art: kopf[1].toLowerCase() as Art,
      seite,
      kennung: kennung ? `${kennung[1]}-${kennung[2]}` : null,
      titel: rest.slice(kennung ? kennung[0].length : 0).replace(TITELPRAEFIX, ""),
      text: einzeilig(zeilen.slice(1).join(" ")),
    });
    return "skip";
  });
  return marken;
}

/** Alle Marken im Wiki (ohne den Prüfkorb selbst und die reservierten Dateien). */
export function alleMarken(wurzel: string): Marke[] {
  return ladeSeiten(wurzel)
    .filter((s) => istInhaltsseite(s) && s.datei !== PRUEFKORB)
    .flatMap(markenDerSeite);
}

/** Inhalt des Prüfkorbs nach dem Frontmatter; hängt nur von den Marken ab. */
export function pruefkorbRumpf(wurzel: string): string {
  const marken = alleMarken(wurzel);
  const teile = [HINWEIS];
  if (marken.length === 0) teile.push("Keine offenen Marken.");
  for (const [art, ueberschrift] of Object.entries(ARTEN)) {
    const eintraege = gruppen(marken.filter((m) => m.art === art));
    if (eintraege.length === 0) continue;
    teile.push(`## ${ueberschrift} (${eintraege.length})`, eintraege.map(eintrag).join("\n"));
  }
  return teile.join("\n\n") + "\n";
}

/** Erwartete Datei: Rumpf wie berechnet; `generated.at` bleibt, solange sich der Rumpf nicht ändert. */
export function erwarteterPruefkorb(wurzel: string, jetzt = new Date()): string {
  const rumpf = pruefkorbRumpf(wurzel);
  let at = jetzt.toISOString().replace(/\.\d+Z$/, "Z");
  if (existsSync(absolut(wurzel, PRUEFKORB))) {
    const bisher = ladeSeite(wurzel, PRUEFKORB);
    const bisherAt = (bisher.frontmatter?.generated as { at?: unknown } | undefined)?.at;
    if (rumpfVon(bisher.text) === rumpf && bisherAt) at = zeitText(bisherAt);
  }
  const kopf = {
    type: "pruefkorb",
    title: "Prüfkorb",
    description: "Offene Widersprüche und nicht belegte Aussagen, die die Kuratierenden entscheiden",
    sources: [],
    generated: { by: "wiki/aufbereiten", at },
  };
  return `---\n${stringify(kopf)}---\n\n${rumpf}`;
}

/** Rumpf einer vorhandenen Prüfkorb-Datei (alles nach dem Frontmatter). */
export function rumpfVon(text: string): string {
  const treffer = /^---\n[\s\S]*?\n---\n\n?/.exec(text);
  return treffer ? text.slice(treffer[0].length) : text;
}

/** Die Zahl einer Kennung (`W-12` → 12); ohne Kennung oder Zahl null. */
function kennungNummer(kennung: string | null): number | null {
  const treffer = /^[WU]-(\d+)$/.exec(kennung ?? "");
  return treffer ? Number(treffer[1]) : null;
}

type Markenregister = Record<Art, number>;

/** Markenregister lesen; fehlt es, gilt für beide Arten 0 (noch nichts vergeben). */
export function liesMarkenregister(wurzel: string): Markenregister {
  const datei = absolut(wurzel, MARKENREGISTER);
  if (!existsSync(datei)) return { widerspruch: 0, unbelegt: 0 };
  const wert = JSON.parse(readFileSync(datei, "utf8")) as Partial<Markenregister>;
  const nr = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0);
  return { widerspruch: nr(wert.widerspruch), unbelegt: nr(wert.unbelegt) };
}

/**
 * Nächste freie Kennung für eine Art: eine Nummer über allen bisher vergebenen (Register und
 * auf den Seiten), wird im Markenregister festgehalten und nie wieder vergeben – auch nicht,
 * wenn die Marke mit dieser Nummer inzwischen aufgelöst ist.
 */
export function naechsteKennung(wurzel: string, art: Art): string {
  const pruefz = PRUEFZEICHEN[art];
  const register = liesMarkenregister(wurzel);
  const aufSeiten = alleMarken(wurzel)
    .filter((m) => m.art === art && m.kennung?.startsWith(`${pruefz}-`))
    .map((m) => kennungNummer(m.kennung) ?? 0);
  const nr = Math.max(register[art], ...aufSeiten, 0) + 1;
  writeFileSync(absolut(wurzel, MARKENREGISTER), JSON.stringify({ ...register, [art]: nr }, null, 2) + "\n");
  return `${pruefz}-${nr}`;
}

/**
 * Einträge je Art: Marken mit gleicher Kennung zu einem Eintrag (alle betroffenen Seiten),
 * Marken ohne Kennung weiterhin je eigener Eintrag (Bestandsverhalten). Sortierung: nach
 * Kennung-Nummer aufsteigend, dann die Marken ohne Kennung in Lesereihenfolge.
 */
function gruppen(marken: Marke[]): Marke[][] {
  const mitKennung = new Map<string, Marke[]>();
  const ohneKennung: Marke[] = [];
  for (const m of marken) {
    if (m.kennung === null) ohneKennung.push(m);
    else {
      const gruppe = mitKennung.get(m.kennung);
      if (gruppe) gruppe.push(m);
      else mitKennung.set(m.kennung, [m]);
    }
  }
  const nummeriert = [...mitKennung.entries()].sort(
    ([a], [b]) => (kennungNummer(a) ?? 0) - (kennungNummer(b) ?? 0) || a.localeCompare(b),
  );
  return [...nummeriert.map(([, gruppe]) => gruppe), ...ohneKennung.map((m) => [m])];
}

function eintrag(gruppe: Marke[]): string {
  const erste = gruppe[0];
  if (erste.kennung === null) {
    // Bisherige Form für Marken ohne Kennung: eine Zeile je Marke.
    const inhalt = [erste.titel && `**${erste.titel}**`, erste.text].filter(Boolean).join(": ");
    const zusatz = inhalt ? ` - ${inhalt}` : "";
    return `* ${seitenVerweis(erste)}${zusatz}`;
  }
  const titel = erste.titel ? ` – ${erste.titel}` : "";
  const seiten = gruppe.map((m) => {
    const zusatz = m.text ? ` - ${m.text}` : "";
    return `  * ${seitenVerweis(m)}${zusatz}`;
  });
  return `* **${erste.kennung}${titel}**\n${seiten.join("\n")}`;
}

function seitenVerweis(m: Marke): string {
  const titel = (typeof m.seite.frontmatter?.title === "string" && m.seite.frontmatter.title.trim()) || m.seite.name;
  const url = encodeURI(`/${m.seite.datei.slice(CONTENT.length + 1)}`);
  const titelText = titel.replace(/([[\]\\])/g, String.raw`\$1`);
  return `[${titelText}](${url})`;
}

/** Eine Zeile ohne Fußnoten (Belege bleiben auf der Seite; im Prüfkorb wären sie ohne sources). */
function einzeilig(text: string): string {
  return text
    .replace(/\[\^[^\]\s]+\]/g, "")
    .replace(/\s+/g, " ")
    .replace(/ ([.,;:])/g, "$1")
    .trim();
}
