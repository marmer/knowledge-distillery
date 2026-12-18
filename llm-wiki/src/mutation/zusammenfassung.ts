// Zusammenfassung eines Mutation-Testing-Laufs (ADR 0011, Ticket #45): überlebende Mutanten als Markdown-Tabelle
// für die Job-Zusammenfassung, im Wochenlauf zusätzlich tote Einträge (Zuordnungen ohne Mutanten).
import type { Zuordnung } from "./zuordnung.ts";
import { type Basis, type Befund, MINDEST_MUTANTEN, prozent } from "./sperrklinke.ts";
import { type Laufzeit, laufzeitAbschnitt } from "./laufzeit.ts";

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

/** Messungen je Datei (Schlüssel relativ zu llm-wiki/) aus allen wirksamen Mutanten eines Berichts. */
export function messungen(bericht: Bericht): Basis {
  const basis: Basis = {};
  for (const [datei, { mutants }] of Object.entries(bericht.files)) {
    if (!datei.startsWith(PRAEFIX)) continue;
    const wirkend = wirksam(mutants);
    basis[datei.slice(PRAEFIX.length)] = {
      gewertet: wirkend.length,
      erkannt: wirkend.filter((m) => !UEBERLEBT.has(m.status)).length,
    };
  }
  return basis;
}

/** Tabellenzelle: Zeilenumbrüche und Trennzeichen entschärfen, damit jede Mutante eine Zeile bleibt. */
function zelle(text: string): string {
  // Ein Durchlauf: Zeilenumbrüche werden Leerzeichen, Backslash und Trennzeichen werden maskiert.
  return text.replace(/[\r\n]+/g, " ").replace(/[\\|]/g, (zeichen) => `\\${zeichen}`);
}

/** Die Dateien, die ohne Messung geblieben sind (Zeitlimit, Abbruch). */
function ohneMessung(laufzeiten: Laufzeit[]): Set<string> {
  return new Set(laufzeiten.filter((l) => l.ergebnis !== "ok").map((l) => l.datei));
}

/** Abschnitt der Sperrklinke: Befunde, „kein Vergleich“ (null) oder „keine Befunde“ (leer). */
function befundeAbschnitt(befunde: Befund[] | null): string[] {
  const zeilen = ["### Score unter der letzten Messung (Warnung, keine Schwelle)", ""];
  if (befunde === null) zeilen.push("Kein Vergleich: keine Basis (llm-wiki/mutation-basis.json).", "");
  else if (befunde.length === 0) zeilen.push("Kein Score unter der letzten Messung.", "");
  else zeilen.push(...befunde.map(befundZeile), "");
  zeilen.push(`Dateien mit weniger als ${MINDEST_MUTANTEN} gewerteten Mutanten sind ausgenommen (Rauschen).`, "");
  return zeilen;
}

function befundZeile(b: Befund): string {
  return `- ${b.datei}: ${prozent(b.basis)} (${b.basis.erkannt} von ${b.basis.gewertet} erkannt) → ${prozent(b.aktuell)} (${b.aktuell.erkannt} von ${b.aktuell.gewertet} erkannt)`;
}

/**
 * Abschnitt im Wochenlauf: Zuordnungen ohne wirksame Mutanten (tote Einträge). Eine Datei mit Fund (Zeitlimit,
 * Abbruch) hat keine Messung, aber sie ist kein toter Eintrag; sie steht im Laufzeit-Abschnitt.
 */
function totAbschnitt(bericht: Bericht, z: Zuordnung, ohne: Set<string>): string[] {
  const tot = Object.keys(z.zuordnung).filter(
    (datei) => !ohne.has(datei) && wirksam(bericht.files[`${PRAEFIX}${datei}`]?.mutants ?? []).length === 0,
  );
  const liste = tot.length === 0 ? ["Keine."] : tot.map((datei) => `- ${PRAEFIX}${datei}`);
  return ["### Tote Einträge (0 Mutanten)", "", ...liste, ""];
}

/**
 * Markdown: Überblick, Tabelle der Überlebenden, im Wochenlauf die toten Einträge und mit Laufzeiten je Datei der
 * Abschnitt dazu (inklusive der Funde ohne Messung).
 */
export function zusammenfassung(
  bericht: Bericht,
  z: Zuordnung,
  { wochen, befunde, laufzeiten }: { wochen: boolean; befunde?: Befund[] | null; laufzeiten?: Laufzeit[] },
): string {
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

  if (befunde !== undefined) zeilen.push(...befundeAbschnitt(befunde));
  if (wochen) zeilen.push(...totAbschnitt(bericht, z, ohneMessung(laufzeiten ?? [])));
  if (laufzeiten !== undefined) zeilen.push(...laufzeitAbschnitt(laufzeiten));

  return zeilen.join("\n");
}
