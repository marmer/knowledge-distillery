// Mutation Testing (ADR 0011, Ticket #45): Positivliste und Quelle→Test-Zuordnung aus test-stryker-mapping.json.
// Die reine Prüflogik steht hier und wird vom Zwangs-Test (test/mutation-zuordnung.test.ts) und von ./brain mutation
// genutzt. Keine Ein- und Ausgabe außer der Prüfung der Dateien, die der Aufrufer übergibt.

/** Inhalt von test-stryker-mapping.json (Pfade relativ zu llm-wiki/). */
export type Zuordnung = {
  /** Ordner oder einzelne Dateien der Positivliste; jede .ts-Datei darin muss entschieden sein. */
  bereiche: string[];
  /** Aufgenommene Quelldateien mit ihren Testdateien. */
  zuordnung: Record<string, string[]>;
  /** Ausgeschlossene Quelldateien mit Begründung. */
  ausgeschlossen: Record<string, string>;
};

/** Die .ts-Dateien aus `dateien`, die in einem der Bereiche liegen (Ordner rekursiv, Dateien als sie selbst). */
export function bereichsdateien(bereiche: string[], dateien: string[]): string[] {
  const ordner = bereiche.map((b) => b.replace(/\/+$/, ""));
  return dateien.filter((d) => d.endsWith(".ts") && ordner.some((b) => d === b || d.startsWith(`${b}/`)));
}

/**
 * Befunde der Zuordnung als Texte; leer heißt: jede Quelldatei ist entschieden und jede Testdatei vorhanden.
 * `quellen` sind die .ts-Dateien der Bereiche, `existiert` prüft einen Pfad relativ zu llm-wiki/.
 */
export function pruefeZuordnung(z: Zuordnung, quellen: string[], existiert: (pfad: string) => boolean): string[] {
  const befunde: string[] = [];
  const quellenMenge = new Set(quellen);

  for (const q of quellen) {
    const aufgenommen = Object.hasOwn(z.zuordnung, q);
    const ausgeschlossen = Object.hasOwn(z.ausgeschlossen, q);
    if (aufgenommen && ausgeschlossen) befunde.push(`doppelt entschieden: ${q} (aufgenommen und ausgeschlossen)`);
    else if (!aufgenommen && !ausgeschlossen)
      befunde.push(`nicht entschieden: ${q} (weder aufgenommen noch ausgeschlossen)`);
  }

  for (const [datei, tests] of Object.entries(z.zuordnung)) {
    if (!quellenMenge.has(datei))
      befunde.push(`Zuordnung zu Datei außerhalb der Bereiche oder nicht vorhanden: ${datei}`);
    if (tests.length === 0) befunde.push(`keine Testdatei für ${datei}`);
    for (const test of tests) {
      if (!existiert(test)) befunde.push(`Testdatei fehlt: ${test} (Zuordnung von ${datei})`);
    }
  }

  for (const [datei, grund] of Object.entries(z.ausgeschlossen)) {
    if (!quellenMenge.has(datei))
      befunde.push(`Ausschluss für Datei außerhalb der Bereiche oder nicht vorhanden: ${datei}`);
    if (grund.trim() === "") befunde.push(`Ausschluss ohne Begründung: ${datei}`);
  }

  return befunde;
}
