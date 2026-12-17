// Zusammenfassung eines Mutation-Testing-Laufs (ADR 0011, Ticket #45): überlebende Mutanten als Markdown-Tabelle
// für die Job-Zusammenfassung, im Wochenlauf zusätzlich tote Einträge (Zuordnungen ohne Mutanten).
import type { Zuordnung } from "./zuordnung.ts";

/** Der Teil des Stryker-JSON-Berichts, den die Zusammenfassung liest. */
export type Bericht = {
  files: Record<string, { mutants: Mutant[] }>;
};

type Mutant = {
  id: string;
  mutatorName: string;
  replacement: string;
  status: string;
  location: { start: { line: number; column: number } };
};

/** Stryker meldet Pfade relativ zum Repo-Wurzelordner; die Zuordnung ist relativ zu llm-wiki/. */
const PRAEFIX = "llm-wiki/";

/** Überlebt im Sinne des Berichts: Stryker hat die Mutante nicht getötet (keine Abdeckung zählt mit). */
const UEBERLEBT = new Set(["Survived", "NoCoverage"]);

/** Mutanten, die zählen: ausgeschlossene (Status Ignored, etwa StringLiteral) nicht. */
function wirksam(mutants: Mutant[]): Mutant[] {
  return mutants.filter((m) => m.status !== "Ignored");
}

/** Berichte mehrerer Shards zu einem Bericht: je Datei die Mutanten aller Berichte, in der Reihenfolge der Berichte. */
export function zusammenfuehren(berichte: Bericht[]): Bericht {
  const files: Bericht["files"] = {};
  for (const bericht of berichte) {
    for (const [datei, { mutants }] of Object.entries(bericht.files)) {
      files[datei] = { mutants: [...(files[datei]?.mutants ?? []), ...mutants] };
    }
  }
  return { files };
}

/** Tabellenzelle: Zeilenumbrüche und Trennzeichen entschärfen, damit jede Mutante eine Zeile bleibt. */
function zelle(text: string): string {
  // Ein Durchlauf: Zeilenumbrüche werden Leerzeichen, Backslash und Trennzeichen werden maskiert.
  return text.replace(/[\r\n]+/g, " ").replace(/[\\|]/g, (zeichen) => `\\${zeichen}`);
}

/** Markdown: Überblick, Tabelle der Überlebenden und (nur im Wochenlauf) die toten Einträge. */
export function zusammenfassung(bericht: Bericht, z: Zuordnung, { wochen }: { wochen: boolean }): string {
  const zeilen: string[] = ["## Mutation Testing (meldend, ADR 0011)", ""];
  let gesamt = 0;
  const ueberlebende: string[] = [];

  for (const [datei, { mutants }] of Object.entries(bericht.files)) {
    for (const m of wirksam(mutants)) {
      gesamt += 1;
      if (!UEBERLEBT.has(m.status)) continue;
      const zeile = m.location.start.line;
      ueberlebende.push(`| ${zelle(datei)} | ${zeile} | ${zelle(m.mutatorName)} | \`${zelle(m.replacement)}\` |`);
    }
  }

  zeilen.push(`Mutanten: ${gesamt}, überlebt: ${ueberlebende.length}.`, "");
  if (ueberlebende.length === 0) {
    zeilen.push("Keine überlebenden Mutanten.", "");
  } else {
    zeilen.push("| Datei | Zeile | Mutation | Ersetzung |", "|---|---|---|---|", ...ueberlebende, "");
  }

  if (wochen) {
    const tot = Object.keys(z.zuordnung).filter(
      (datei) => wirksam(bericht.files[`${PRAEFIX}${datei}`]?.mutants ?? []).length === 0,
    );
    zeilen.push("### Tote Einträge (0 Mutanten)", "");
    if (tot.length === 0) zeilen.push("Keine.", "");
    else zeilen.push(...tot.map((datei) => `- ${PRAEFIX}${datei}`), "");
  }

  return zeilen.join("\n");
}
