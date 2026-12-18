// Gewichte je Datei für die Shard-Verteilung im Wochenlauf (ADR 0011, Ticket #169): die gemessene Laufzeit je Datei
// aus laufzeit.tsv (Ticket #168) statt der Dateigröße. Die Gewichte stehen versioniert in
// llm-wiki/mutation-gewichte.json; die Verteilung liest nur diese Datei und ändert sich so nur mit einem Commit,
// nicht bei jeder Messschwankung. Reine Logik: Ein- und Ausgabe macht der Aufrufer.
import { Abbruch } from "../abbruch.ts";
import type { Laufzeit } from "./laufzeit.ts";

/** Sekunden, die eine Datei ohne Messwert erhält (neue Datei, Abbruch im Messlauf). Steht zusätzlich in der Datei. */
export const STANDARD_SEKUNDEN = 600;

/** Inhalt von llm-wiki/mutation-gewichte.json: Sekunden je Quelldatei (relativ zu llm-wiki/) und der Standardwert. */
export type Gewichte = { standard: number; dateien: Record<string, number> };

/** Der Schlüssel für die Sekunden je Datei zu einem Gewicht; ohne Messung gilt der Standardwert. */
export function gewichtFuer(gewichte: Gewichte, datei: string): number {
  return Object.hasOwn(gewichte.dateien, datei) ? gewichte.dateien[datei] : gewichte.standard;
}

const istGanzzahlPositiv = (wert: unknown): wert is number => Number.isInteger(wert) && (wert as number) > 0;

/** Liest llm-wiki/mutation-gewichte.json; kaputte Werte brechen ab, statt still mit falschen Gewichten zu planen. */
export function parseGewichte(text: string): Gewichte {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Abbruch("Gewichte (mutation-gewichte.json) sind kein gültiges JSON.");
  }
  const { standard, dateien } = (json ?? {}) as { standard?: unknown; dateien?: unknown };
  if (!istGanzzahlPositiv(standard)) throw new Abbruch("Gewichte (mutation-gewichte.json) ohne gültigen „standard“.");
  if (typeof dateien !== "object" || dateien === null || Array.isArray(dateien)) {
    throw new Abbruch("Gewichte (mutation-gewichte.json) ohne Abschnitt „dateien“.");
  }
  for (const [datei, sekunden] of Object.entries(dateien)) {
    if (!istGanzzahlPositiv(sekunden)) {
      throw new Abbruch(`Gewichte (mutation-gewichte.json), ungültiger Eintrag: ${datei}`);
    }
  }
  return { standard, dateien: dateien as Record<string, number> };
}

/**
 * Gewichte aus den Laufzeiten eines vollen Laufs. Zeitlimit-Zeilen zählen mit ihrem Limit (die echte Laufzeit ist
 * größer, das Limit ist die untere Grenze); Abbrüche (fehler) sind keine Messung und bleiben ohne Eintrag. Mehrere
 * Zeilen derselben Datei ergeben die längste.
 */
export function gewichteAus(laufzeiten: Laufzeit[]): Gewichte {
  const dateien: Record<string, number> = {};
  for (const { datei, sekunden, ergebnis } of laufzeiten) {
    if (ergebnis === "fehler") continue;
    const wert = Math.max(1, Math.round(sekunden));
    dateien[datei] = Math.max(wert, dateien[datei] ?? 0);
  }
  return {
    standard: STANDARD_SEKUNDEN,
    dateien: Object.fromEntries(Object.entries(dateien).sort(([a], [b]) => a.localeCompare(b))),
  };
}

/** Die Gewichte als Datei: sortiert, mit kurzem Hinweis, damit ein Diff lesbar bleibt. */
export function gewichteDatei(gewichte: Gewichte): string {
  const inhalt = {
    _hinweis:
      "Gewichte der Shard-Verteilung Mutation Testing (ADR 0011, Ticket #169): gemessene Laufzeit je Datei in Sekunden " +
      "aus dem vollen Wochenlauf (laufzeit.tsv). Dateien ohne Eintrag gelten mit „standard“. Neu erzeugen: " +
      "./brain mutation --zusammenfassen <ordner> (schreibt gewichte.json), dann per PR ersetzen.",
    standard: gewichte.standard,
    dateien: gewichte.dateien,
  };
  return `${JSON.stringify(inhalt, null, 2)}\n`;
}
