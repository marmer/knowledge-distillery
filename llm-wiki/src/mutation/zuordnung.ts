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

/** Ordner ohne abschließenden Schrägstrich (ein einzelner genügt; die Form ist durch die Eingabe festgelegt). */
function ohneSchluss(bereich: string): string {
  return bereich.endsWith("/") ? bereich.slice(0, -1) : bereich;
}

/** Die .ts-Dateien aus `dateien`, die in einem der Bereiche liegen (Ordner rekursiv, Dateien als sie selbst). */
export function bereichsdateien(bereiche: string[], dateien: string[]): string[] {
  const ordner = bereiche.map(ohneSchluss);
  return dateien.filter((d) => d.endsWith(".ts") && ordner.some((b) => d === b || d.startsWith(`${b}/`)));
}

/** Befund für eine Quelldatei, die nicht genau einmal entschieden ist (leer, wenn sie genau einmal entschieden ist). */
function entscheidungsBefund(datei: string, z: Zuordnung): string[] {
  const aufgenommen = Object.hasOwn(z.zuordnung, datei);
  const ausgeschlossen = Object.hasOwn(z.ausgeschlossen, datei);
  if (aufgenommen && ausgeschlossen) return [`doppelt entschieden: ${datei} (aufgenommen und ausgeschlossen)`];
  if (!aufgenommen && !ausgeschlossen) return [`nicht entschieden: ${datei} (weder aufgenommen noch ausgeschlossen)`];
  return [];
}

/** Befunde einer Zuordnung: Datei in den Bereichen, Testliste gefüllt, Testdateien vorhanden. */
function zuordnungsBefunde(
  datei: string,
  tests: string[],
  quellen: ReadonlySet<string>,
  existiert: (pfad: string) => boolean,
): string[] {
  const befunde: string[] = [];
  if (!quellen.has(datei)) befunde.push(`Zuordnung zu Datei außerhalb der Bereiche oder nicht vorhanden: ${datei}`);
  if (tests.length === 0) befunde.push(`keine Testdatei für ${datei}`);
  for (const test of tests) {
    if (!existiert(test)) befunde.push(`Testdatei fehlt: ${test} (Zuordnung von ${datei})`);
  }
  return befunde;
}

/** Befunde eines Ausschlusses: Datei in den Bereichen und eine nicht leere Begründung. */
function ausschlussBefunde(datei: string, grund: string, quellen: ReadonlySet<string>): string[] {
  const befunde: string[] = [];
  if (!quellen.has(datei)) befunde.push(`Ausschluss für Datei außerhalb der Bereiche oder nicht vorhanden: ${datei}`);
  if (grund.trim() === "") befunde.push(`Ausschluss ohne Begründung: ${datei}`);
  return befunde;
}

/**
 * Befunde der Zuordnung als Texte; leer heißt: jede Quelldatei ist entschieden und jede Testdatei vorhanden.
 * `quellen` sind die .ts-Dateien der Bereiche, `existiert` prüft einen Pfad relativ zu llm-wiki/.
 */
export function pruefeZuordnung(z: Zuordnung, quellen: string[], existiert: (pfad: string) => boolean): string[] {
  const quellenMenge = new Set(quellen);
  return [
    ...quellen.flatMap((datei) => entscheidungsBefund(datei, z)),
    ...Object.entries(z.zuordnung).flatMap(([datei, tests]) =>
      zuordnungsBefunde(datei, tests, quellenMenge, existiert),
    ),
    ...Object.entries(z.ausgeschlossen).flatMap(([datei, grund]) => ausschlussBefunde(datei, grund, quellenMenge)),
  ];
}
