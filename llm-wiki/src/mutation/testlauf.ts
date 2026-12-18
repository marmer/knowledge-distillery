// Command-Runner von Stryker (ADR 0011, Ticket #45): führt je Mutante die Testdateien der mutierten Quelldatei aus.
// Stryker gibt dem Befehl keine Mutante mit. Deshalb vergleicht er die Sandbox-Kopie des Unterbaus (cwd) mit dem
// Original (BRAIN_MUTATION_ORIGINAL, von ./brain mutation gesetzt): Die eine Datei, die abweicht, ist die mutierte.
// Ohne Abweichung (Trockenlauf) laufen die Testdateien aller aufgenommenen Quellen.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Zuordnung } from "./zuordnung.ts";

/** Inhalt zweier Dateien gleich? Fehlt eine, gilt sie als verschieden. */
function gleich(a: string, b: string): boolean {
  try {
    return readFileSync(a, "utf8") === readFileSync(b, "utf8");
  } catch {
    return false;
  }
}

/**
 * Die Testdateien für die Mutante in `kopie`: die Tests der abweichenden Quelldatei. Ohne Abweichung (Trockenlauf)
 * die Tests der Auswahl (Standard: alle aufgenommenen Quellen).
 */
export function testdateienFuer(z: Zuordnung, kopie: string, original: string, auswahl?: string[]): string[] {
  const quellen = auswahl ?? Object.keys(z.zuordnung);
  const geaendert = quellen.filter((q) => !gleich(join(kopie, q), join(original, q)));
  const relevant = geaendert.length > 0 ? geaendert : quellen;
  return [...new Set(relevant.flatMap((q) => z.zuordnung[q] ?? []))];
}

/**
 * Führt die Tests einer Mutante aus (im Command-Runner). `kopie` ist der Unterbau der Sandbox, `original` der Unterbau
 * des Repos; `auswahl` begrenzt den Trockenlauf auf die gewählten Quellen. Rückgabe: Exit-Code der Tests.
 */
export function laufeMutante(
  kopie: string,
  original: string,
  auswahl?: string[],
  ausgabe: "inherit" | "pipe" = "inherit",
): number {
  const z = JSON.parse(readFileSync(join(original, "test-stryker-mapping.json"), "utf8")) as Zuordnung;
  const tests = testdateienFuer(z, kopie, original, auswahl);
  const lauf = spawnSync(process.execPath, ["--test", ...tests], { cwd: kopie, stdio: ausgabe });
  return lauf.status ?? 1;
}

/**
 * Die Auswahl aus BRAIN_MUTATION_QUELLEN (kommagetrennt). Leer oder nicht gesetzt heißt: alle aufgenommenen Quellen
 * (undefined), wie beim Trockenlauf; eine leere Liste würde node --test ohne Dateien starten.
 */
export function auswahlAusUmgebung(wert: string | undefined): string[] | undefined {
  const quellen = (wert ?? "").split(",").filter((q) => q !== "");
  return quellen.length > 0 ? quellen : undefined;
}

/**
 * Einstieg als Command-Runner (Stryker ruft die Datei direkt auf): Original und Auswahl kommen aus der Umgebung,
 * der Unterbau der Sandbox liegt unter llm-wiki/ im Arbeitsordner. Rückgabe: Exit-Code.
 */
export function kommando(env: NodeJS.ProcessEnv, arbeitsordner: string): number {
  const original = env.BRAIN_MUTATION_ORIGINAL;
  if (!original) {
    console.error("testlauf: BRAIN_MUTATION_ORIGINAL fehlt (Aufruf nur über ./brain mutation).");
    return 2;
  }
  const auswahl = auswahlAusUmgebung(env.BRAIN_MUTATION_QUELLEN);
  return laufeMutante(join(arbeitsordner, "llm-wiki"), original, auswahl);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = kommando(process.env, process.cwd());
}
