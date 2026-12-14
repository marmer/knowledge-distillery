// Ähnlichkeitsmeldung: Vergleicht den Auszug einer Quelle mit den Auszügen der anderen Quellen
// (je die neueste Fassung). Sehr ähnliche Auszüge deuten auf eine Zweitfassung oder ein Resave
// (Ingest, Schritt 4: überspringen oder als Bestätigungsfassung führen); das Entscheiden bleibt
// beim Agenten, der Befehl meldet nur.
import { readFileSync } from "node:fs";
import type { Quelle } from "../quellen/register.ts";
import { ladeRegister, letzteFassung } from "../quellen/register.ts";
import { erzeugeAuszug } from "./erzeugen.ts";
import { absolut } from "../wurzel.ts";

/** Gemeinsame Fünf-Wort-Folgen ab diesem Anteil (Jaccard) gelten als sehr ähnlich. */
const GRENZE = 0.7;
/** Weniger Fünf-Wort-Folgen vergleicht die Meldung nicht (leere und kurze Vorlagen). */
const MIN_SHINGLES = 20;

export type Treffer = { quelle: string; fassung: string; wert: number; umfang: { eigene: number; andere: number } };

/** Andere Quellen, deren Auszug dem Auszug dieser Quelle sehr ähnlich ist. */
export async function aehnliche(wurzel: string, quelle: Quelle, zielText: string): Promise<Treffer[]> {
  const eigene = shingles(zielText);
  if (eigene.size < MIN_SHINGLES) return [];
  const eigeneWorte = wortzahl(zielText);
  const treffer: Treffer[] = [];
  for (const andere of ladeRegister(wurzel).quellen) {
    if (andere.id === quelle.id) continue;
    const fassung = letzteFassung(andere);
    if (!fassung) continue;
    let text: string;
    try {
      text = readFileSync(absolut(wurzel, await erzeugeAuszug(wurzel, andere.id, fassung.datei)), "utf8");
    } catch {
      continue; // ohne Auszug (kein Adapter, unlesbar) bleibt die Quelle außen vor
    }
    const wert = jaccard(eigene, shingles(text));
    if (wert >= GRENZE) {
      treffer.push({
        quelle: andere.id,
        fassung: fassung.datei,
        wert,
        umfang: { eigene: eigeneWorte, andere: wortzahl(text) },
      });
    }
  }
  return treffer.sort((a, b) => b.wert - a.wert);
}

/** Meldung des Treffers für die Kommandozeile. */
export function aehnlichMeldung(t: Treffer): string {
  return (
    `Der Auszug ähnelt stark der Fassung ${t.fassung} der Quelle ${t.quelle} ` +
    `(${Math.round(t.wert * 100)} % gemeinsamer Fünf-Wort-Folgen, ` +
    `${t.umfang.eigene} gegen ${t.umfang.andere} Wörter): mögliche Zweitfassung oder Resave – ` +
    "prüfen, ob die Quelle übersprungen werden kann (Schritt 4) oder als Bestätigungsfassung geführt wird."
  );
}

/** Zeilen ohne Kopf, Stellenmarken und Überschriften, als klein- und satzzeichenlose Wortfolge. */
function normalisiere(text: string): string {
  return text
    .split("\n")
    .filter((zeile) => !/^\s*(<!--|\[Stelle:)/.test(zeile) && !/^#{1,6} /.test(zeile))
    .join(" ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Fünf-Wort-Folgen der Texts als Menge (Mehrfachvorkommen zählen einmal). */
function shingles(text: string): Set<string> {
  const worte = normalisiere(text).split(" ").filter(Boolean);
  const folge = new Set<string>();
  for (let i = 0; i + 5 <= worte.length; i++) folge.add(worte.slice(i, i + 5).join(" "));
  return folge;
}

/** Zahl der Wörter des normalisierten Texts. */
function wortzahl(text: string): number {
  return normalisiere(text).split(" ").filter(Boolean).length;
}

/** Jaccard-Schnitt zweier Mengen (gemeinsam / insgesamt). */
function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let gemeinsam = 0;
  for (const x of a) if (b.has(x)) gemeinsam++;
  return gemeinsam / (a.size + b.size - gemeinsam);
}
