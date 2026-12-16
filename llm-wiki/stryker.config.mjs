// Stryker-Konfiguration für Mutation Testing (ADR 0011, Ticket #45). Bewusst dünn: Welche Quelldateien mutiert
// werden, steht in test-stryker-mapping.json; welche Tests je Mutante laufen, wählt der Command-Runner
// (src/mutation/testlauf.ts). Nur meldend: keine Schwelle bricht den Lauf ab (thresholds.break ist null).
import { readFileSync } from "node:fs";

const zuordnung = JSON.parse(readFileSync(new URL("./test-stryker-mapping.json", import.meta.url), "utf8"));

export default {
  testRunner: "command",
  // Stryker läuft im Wurzelordner des Repos (der Unterbau braucht ../../brain). Kopiert wird das Launcher-Skript und
  // der Unterbau; Verzeichnis-Symlinks (Skill-Stubs in den Fixtures) kann Stryker nicht kopieren.
  ignorePatterns: ["**", "!brain", "!llm-wiki/**", "llm-wiki/node_modules/**", "**/.claude/**", "**/.agents/**"],
  commandRunner: { command: "node llm-wiki/src/mutation/testlauf.ts" },
  mutate: Object.keys(zuordnung.zuordnung).map((p) => `llm-wiki/${p}`),
  // Ausgaben liegen im ignorierten Ordner .brain/ des Repos (Zwischenstände, ADR 0010 und AGENTS.md).
  reporters: ["clear-text", "json", "html"],
  jsonReporter: { fileName: ".brain/mutation/mutation.json" },
  htmlReporter: { fileName: ".brain/mutation/bericht.html" },
  incrementalFile: ".brain/mutation/incremental.json",
  concurrency: 4,
  // Großzügig: unter Rechnerlast meldet Stryker sonst Timeouts als erkannt (Pilot, #35).
  timeoutMS: 240000,
  // Meldungstexte und Regelnamen sind Zeichenketten; ihre Mutanten sind Rauschen (Pilot, #35).
  mutator: { excludedMutations: ["StringLiteral"] },
  // Stryker schreibt die tsconfig nur um, wenn sie extends- oder references-Verweise hat; der Unterbau hat keine.
  // Das Umschreiben lädt die TypeScript-JS-API, die TypeScript 7 nicht mehr bietet (und die Laufzeit-Images
  // ohne typescript haben). Ein nicht vorhandener Name schaltet es aus.
  tsconfigFile: "llm-wiki/stryker-tsconfig-nicht-vorhanden.json",
  thresholds: { high: 80, low: 60, break: null },
  logLevel: "warn",
};
