// Sperrklinke für Mutation Testing (ADR 0011, Ticket #120): der Score je Datei darf gegenüber der letzten Messung
// auf main nicht sinken. Zunächst nur Warnung, kein Gate. Die Basis ist die Messung des letzten vollen Wochenlaufs
// auf main, versioniert in llm-wiki/mutation-basis.json. Reine Logik: Ein- und Ausgabe macht der Aufrufer.
import { Abbruch } from "../abbruch.ts";

/** Gewertete Mutanten einer Datei und davon erkannte (getötet oder Timeout); überlebte zählen nicht. */
export type Messung = { gewertet: number; erkannt: number };

/** Messungen je Quelldatei, Pfade relativ zu llm-wiki/. */
export type Basis = Record<string, Messung>;

/**
 * Ausnahme für Rauschen: Dateien mit weniger gewerteten Mutanten (in der Basis oder im aktuellen Lauf) werden nicht
 * verglichen. Bei 30 Mutanten verschiebt eine einzelne Mutante den Score um höchstens 3,4 Punkte.
 */
export const MINDEST_MUTANTEN = 30;

/** Eine Datei, deren Score unter der Basis liegt. */
export type Befund = { datei: string; basis: Messung; aktuell: Messung };

/** Score als Prozent mit einer Nachkommastelle und deutschem Komma, z. B. „69,9 %“. */
export function prozent(m: Messung): string {
  return `${((100 * m.erkannt) / m.gewertet).toFixed(1).replace(".", ",")} %`;
}

/**
 * Die Dateien, deren Score im aktuellen Lauf unter der Basis liegt. Der Vergleich ist exakt über Ganzzahlen
 * (erkannt/gewertet), ohne Rundung: Ein Score gilt als gesunken, sobald der Bruch kleiner ist.
 */
export function sperrklinke(basis: Basis, aktuell: Basis): Befund[] {
  const befunde: Befund[] = [];
  for (const datei of Object.keys(basis).sort((a, b) => a.localeCompare(b))) {
    if (!Object.hasOwn(aktuell, datei)) continue;
    const b = basis[datei];
    const a = aktuell[datei];
    if (b.gewertet < MINDEST_MUTANTEN || a.gewertet < MINDEST_MUTANTEN) continue;
    if (a.erkannt * b.gewertet < b.erkannt * a.gewertet) befunde.push({ datei, basis: b, aktuell: a });
  }
  return befunde;
}

/** Die Basis als Datei: sortiert, mit kurzem Hinweis, damit ein Diff lesbar bleibt. */
export function basisDatei(basis: Basis): string {
  const dateien = Object.fromEntries(
    Object.keys(basis)
      .sort((a, b) => a.localeCompare(b))
      .map((datei) => [datei, basis[datei]]),
  );
  const inhalt = {
    _hinweis:
      "Sperrklinke Mutation Testing (ADR 0011, Ticket #120): Messung des letzten vollen Wochenlaufs auf main. " +
      "Neu erzeugen: ./brain mutation --zusammenfassen <ordner> (schreibt basis.json), dann per PR ersetzen.",
    dateien,
  };
  return `${JSON.stringify(inhalt, null, 2)}\n`;
}

/** Liest eine Basis-Datei; kaputte Werte brechen ab, statt still zu verglichen. */
export function parseBasis(text: string): Basis {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Abbruch("Basis (mutation-basis.json) ist kein gültiges JSON.");
  }
  const dateien = (json as { dateien?: unknown } | null)?.dateien;
  if (typeof dateien !== "object" || dateien === null || Array.isArray(dateien)) {
    throw new Abbruch("Basis (mutation-basis.json) ohne Abschnitt „dateien“.");
  }
  const basis: Basis = {};
  for (const [datei, eintrag] of Object.entries(dateien)) {
    const { gewertet, erkannt } = (eintrag ?? {}) as Partial<Messung>;
    const gueltig =
      Number.isInteger(gewertet) &&
      Number.isInteger(erkannt) &&
      (gewertet as number) >= 0 &&
      (erkannt as number) >= 0 &&
      (erkannt as number) <= (gewertet as number);
    if (!gueltig) throw new Abbruch(`Basis (mutation-basis.json), ungültiger Eintrag: ${datei}`);
    basis[datei] = { gewertet: gewertet as number, erkannt: erkannt as number };
  }
  return basis;
}

/** GitHub-Anmerkungen (::warning::), eine je Befund; die Zeilen erscheinen im Log des Laufs, nie als Fehler. */
export function warnZeilen(befunde: Befund[]): string[] {
  return befunde.map(
    (b) =>
      `::warning title=Mutation Testing (Sperrklinke)::${b.datei}: Score ${prozent(b.basis)} (Basis) → ${prozent(b.aktuell)} (aktuell), keine Schwelle, nur Hinweis`,
  );
}
