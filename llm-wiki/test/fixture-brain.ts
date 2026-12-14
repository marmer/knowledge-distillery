// Testhilfe: stellt ein Brain aus einem synthetischen Fixture bereit (ADR 0007).
// Fixtures liegen unter llm-wiki/fixtures/<name>/ als vollständige Brain-Wurzel (Konfiguration, raw/, content/,
// protokoll/) und sind rein synthetisch: nichts darin stammt aus echten Dokumenten.
// Jeder Aufruf liefert eine eigene Kopie in einem temporären Verzeichnis; Tests dürfen sie frei verändern.
import { cpSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, statSync, type Dirent } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** Ordner mit allen Fixtures. */
export const FIXTURES = fileURLToPath(new URL("../fixtures/", import.meta.url));

/** Das Fixture-Brain im aktuellen Format 2 mit eingebauten Problemfällen (siehe Tests in fixture-brain.test.ts). */
export const BRAIN_FORMAT_2 = "brain-format-2";
/** Dasselbe Brain eingefroren im Format 1 (alte Namen); Ausgangspunkt der Migration nach Format 2. */
export const BRAIN_FORMAT_1 = "brain-format-1";

/** Kopiert das Fixture `name` in ein neues temporäres Verzeichnis und gibt dessen Wurzel zurück (für brainCli()). */
export function fixtureBrain(name: string = BRAIN_FORMAT_2): string {
  const wurzel = mkdtempSync(join(tmpdir(), `brain-fixture-${name}-`));
  // verbatimSymlinks: relative Softlinks (Skill-Stubs) bleiben relativ, statt auf das Fixture zu zeigen.
  cpSync(join(FIXTURES, name), wurzel, { recursive: true, verbatimSymlinks: true });
  return wurzel;
}

/** Platzhalter, damit das Versionsverwaltungssystem leere Ordner der Fixtures behält; gehört nicht zur Struktur. */
const PLATZHALTER = ".keep";

export type Baum = {
  ordner: string[];
  dateien: Record<string, string>;
  /** Softlinks: Pfad → Ziel des Links (so wie er gespeichert ist, nicht aufgelöst) */
  links: Record<string, string>;
  /** Pfade der ausführbaren Dateien */
  ausfuehrbar: string[];
};

/** Ordner und Dateien (Pfad → Inhalt) unter `wurzel` ohne Platzhalter, .git und .brain (rechnerspezifisch). */
export function baum(wurzel: string): Baum {
  const eintraege = readdirSync(wurzel, { recursive: true, withFileTypes: true }) as Dirent[];
  const ordner: string[] = [];
  const dateien: Record<string, string> = {};
  const links: Record<string, string> = {};
  const ausfuehrbar: string[] = [];
  for (const e of eintraege) {
    const pfad = relative(wurzel, join(e.parentPath, e.name)).split("\\").join("/");
    // readdir folgt Softlinks auf Ordner: Einträge unterhalb eines Links sind Spiegelungen, keine eigenen Dateien.
    if (Object.keys(links).some((l) => pfad.startsWith(`${l}/`))) continue;
    if (e.name === PLATZHALTER || /^\.(git|brain)(\/|$)/.test(pfad)) continue;
    if (e.isSymbolicLink()) links[pfad] = readlinkSync(join(wurzel, pfad));
    else if (e.isDirectory()) ordner.push(pfad);
    else {
      dateien[pfad] = readFileSync(join(wurzel, pfad), "utf8");
      if ((statSync(join(wurzel, pfad)).mode & 0o111) !== 0) ausfuehrbar.push(pfad);
    }
  }
  return { ordner: ordner.sort(), dateien, links, ausfuehrbar: ausfuehrbar.sort() };
}
