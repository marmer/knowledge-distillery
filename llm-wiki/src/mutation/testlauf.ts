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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const original = process.env.BRAIN_MUTATION_ORIGINAL;
  if (!original) {
    console.error("testlauf: BRAIN_MUTATION_ORIGINAL fehlt (Aufruf nur über ./brain mutation).");
    process.exitCode = 2;
  } else {
    // Stryker läuft im Repo-Wurzelordner der Sandbox; der Unterbau liegt darin unter llm-wiki/.
    const kopie = join(process.cwd(), "llm-wiki");
    const z = JSON.parse(readFileSync(join(original, "test-stryker-mapping.json"), "utf8")) as Zuordnung;
    // Stryker mutiert nur die ausgewählten Quellen (./brain mutation); der Trockenlauf prüft nur deren Tests.
    const auswahl = process.env.BRAIN_MUTATION_QUELLEN?.split(",").filter((q) => q !== "") || undefined;
    const tests = testdateienFuer(z, kopie, original, auswahl);
    const lauf = spawnSync(process.execPath, ["--test", ...tests], { cwd: kopie, stdio: "inherit" });
    process.exitCode = lauf.status ?? 1;
  }
}
