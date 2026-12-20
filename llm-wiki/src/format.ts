// Format-Modul (ADR 0007): beschreibt an einer Stelle, wie ein Brain eines Formats aufgebaut ist.
// layout(version): die Sollstruktur (Ordner und Pflichtdateien mit Inhalt) für ./brain anlegen; es gibt sie nur
// für das aktuelle Format. Das Layout kennt kein Engine-Material und kein arc42: Der Bereich arc42 entsteht
// beim ersten Aufruf des arc42-Skills (befehle/skill.ts).
// migriere(wurzel, von): hebt ein Brain im Fenster Schritt für Schritt auf das aktuelle Format. Die Schritte
// liegen in migration/; nur sie (und felder.ts zum Lesen im Fenster) dürfen Namen älterer Formate kennen.
// Der Seam der Schritte bleibt intern, bis ein zweiter Schritt existiert.
import { AKTUELLE_FORMAT_VERSION, KONFIGURATION } from "./brain.ts";
import { readFileSync } from "node:fs";
import { format1Nach2, type Schrittergebnis } from "./migration/format-1-nach-2.ts";
import { fileURLToPath } from "node:url";
import { GITATTRIBUTES } from "./gitattributes.ts";
import { GITIGNORE } from "./gitignore.ts";
import { katalog, linkPfad, linkZiel, stubInhalt, stubPfad } from "./skills.ts";
import { CONTENT, RAW } from "./wurzel.ts";

const LAUNCHER = fileURLToPath(new URL("../launcher/brain", import.meta.url));
const VORLAGE_AGENTS = fileURLToPath(new URL("../vorlage/AGENTS.md", import.meta.url));
/** Name des Launchers im Brain. */
const LAUNCHER_NAME = "brain";

/** Sollstruktur eines leeren Brains; alle Pfade relativ zur Brain-Wurzel, mit "/" getrennt. */
export type Layout = {
  /** Ordner, die ein leeres Brain enthält (auch leere), übergeordnete Ordner eingeschlossen. */
  ordner: string[];
  /** Pflichtdateien: Pfad → Inhalt im leeren Brain. */
  dateien: Record<string, string>;
  /** Softlinks: Pfad → Ziel des Links (relativ zum Ordner des Links). */
  links: Record<string, string>;
  /** Pflichtdateien (Schlüssel von `dateien`), die ausführbar sein müssen. */
  ausfuehrbar: string[];
};

/** Sollstruktur eines leeren Brains im Format `version`. */
export function layout(version: number): Layout {
  if (version !== AKTUELLE_FORMAT_VERSION) throw new Error(`Kein Layout für Format ${version}`);
  const dateien: Record<string, string> = {
    // engine-quelle: Git-Quelle der Engine für ./brain einrichten; leer, bis anlegen sie einträgt.
    [KONFIGURATION]: `${JSON.stringify({ format: version, "engine-quelle": "" }, null, 2)}\n`,
    [LAUNCHER_NAME]: readFileSync(LAUNCHER, "utf8"),
    "AGENTS.md": readFileSync(VORLAGE_AGENTS, "utf8"),
    ".gitignore": GITIGNORE,
    // raw/** unter Git LFS (ADR 0003, Spec #195 Ticket #199); nur für neue Brains, bestehende bleiben unangetastet.
    ".gitattributes": GITATTRIBUTES,
    ...Object.fromEntries(katalog().map((name) => [stubPfad(name), stubInhalt(name)])),
  };
  const links = Object.fromEntries(katalog().map((name) => [linkPfad(name), linkZiel(name)]));
  const oberordner = [...Object.keys(dateien), ...Object.keys(links)].flatMap((pfad) => {
    const teile = pfad.split("/").slice(0, -1);
    return teile.map((_, i) => teile.slice(0, i + 1).join("/"));
  });
  return {
    ordner: [...new Set([RAW, CONTENT, ".local", ...oberordner])],
    dateien,
    links,
    ausfuehrbar: [LAUNCHER_NAME],
  };
}

/** Sollstruktur im aktuellen Format: das schreibt ./brain anlegen. */
export function aktuellesLayout(): Layout {
  return layout(AKTUELLE_FORMAT_VERSION);
}

/** Geordnete Migrationsschritte: jeder hebt genau eine Format-Version an. */
const SCHRITTE: { von: number; nach: number; fuehreAus: (wurzel: string) => Schrittergebnis }[] = [
  { von: 1, nach: 2, fuehreAus: format1Nach2 },
];

export type Migration = { schritte: string[]; dateien: string[]; hinweise: string[] };

/** Hebt das Brain in `wurzel` vom Format `von` auf das aktuelle Format (nur der Arbeitsbaum, ohne Commit). */
export function migriere(wurzel: string, von: number): Migration {
  const ergebnis: Migration = { schritte: [], dateien: [], hinweise: [] };
  let format = von;
  for (const schritt of SCHRITTE.filter((s) => s.von >= von)) {
    if (schritt.von !== format) throw new Error(`Kein Migrationsschritt von Format ${format}`);
    const r = schritt.fuehreAus(wurzel);
    ergebnis.schritte.push(`Format ${schritt.von} → ${schritt.nach}`);
    ergebnis.dateien.push(...r.dateien);
    ergebnis.hinweise.push(...r.hinweise);
    format = schritt.nach;
  }
  if (format !== AKTUELLE_FORMAT_VERSION) throw new Error(`Kein Migrationsweg von Format ${von}`);
  ergebnis.dateien = [...new Set(ergebnis.dateien)].sort((a, b) => a.localeCompare(b));
  return ergebnis;
}
