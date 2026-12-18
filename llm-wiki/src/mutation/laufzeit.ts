// Laufzeit je Datei im Wochenlauf (ADR 0011, Ticket #168): der Shard-Job schreibt je mutierter Datei eine Zeile in
// laufzeit.tsv (Datei, Sekunden, Ergebnis, Exit-Code). Eine Datei, die ihr Zeitlimit reißt, ist ein Fund
// (Ergebnis zeitlimit), kein toter Eintrag der Zuordnung.

export type Ergebnis = "ok" | "zeitlimit" | "fehler";

/** Eine Zeile aus laufzeit.tsv; Datei relativ zu llm-wiki/. */
export type Laufzeit = { datei: string; sekunden: number; ergebnis: Ergebnis; exit: number };

const ERGEBNISSE: readonly string[] = ["ok", "zeitlimit", "fehler"];

/** Die Zeilen von laufzeit.tsv; Zeilen mit unbekanntem Ergebnis oder ohne Datei zählen nicht. */
export function parseLaufzeiten(text: string): Laufzeit[] {
  return text.split("\n").flatMap((zeile) => {
    const [datei, sekunden, ergebnis, exit] = zeile.split("\t");
    if (!datei || !ERGEBNISSE.includes(ergebnis)) return [];
    return [{ datei, sekunden: Number(sekunden), ergebnis: ergebnis as Ergebnis, exit: Number(exit) }];
  });
}

/** Minuten mit einer Nachkommastelle und deutschem Komma, z. B. „18,8“. */
function minuten(sekunden: number): string {
  return (sekunden / 60).toFixed(1).replace(".", ",");
}

function befund(l: Laufzeit): string {
  if (l.ergebnis === "zeitlimit") return `Zeitlimit überschritten (Exit ${l.exit}); der Shard lief weiter`;
  return `Lauf abgebrochen (Exit ${l.exit})`;
}

/**
 * Abschnitt der Zusammenfassung: Laufzeit je Datei (längste zuerst) und die Funde, die keine Messung haben
 * (Zeitlimit, Abbruch). Eine Datei mit Fund ist in der Tabelle der Überlebenden nicht vertreten.
 */
export function laufzeitAbschnitt(laufzeiten: Laufzeit[]): string[] {
  const sortiert = [...laufzeiten].sort((a, b) => b.sekunden - a.sekunden || a.datei.localeCompare(b.datei));
  const zeilen = [
    "### Laufzeit je Datei (ADR 0011, Ticket #168)",
    "",
    "| Datei | Minuten | Ergebnis |",
    "|---|---|---|",
    ...sortiert.map((l) => `| ${l.datei} | ${minuten(l.sekunden)} | ${l.ergebnis} |`),
    "",
  ];
  const funde = sortiert.filter((l) => l.ergebnis !== "ok");
  if (funde.length === 0) return [...zeilen, "Keine Funde ohne Messung.", ""];
  return [...zeilen, "### Funde ohne Messung", "", ...funde.map((l) => `- ${l.datei}: ${befund(l)}`), ""];
}
