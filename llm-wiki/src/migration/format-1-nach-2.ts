// Migrationsschritt Format 1 → 2 (#373, ADR 0007): die Umbenennung von „wiki“ zu „brain“.
// Nur Migrationsschritte (und felder.ts zum Lesen im Fenster) dürfen Namen älterer Formate kennen.
//
// Was der Schritt tut (alles im Arbeitsbaum des Brains; den Commit macht der Befehl):
//   - Konfigurationsdatei wiki-konfig.json → brain-konfig.json, format: 2, Feld engine-quelle ergänzt
//   - Frontmatter in content/: Felder x-wiki-<name> → x-brain-<name> (Werte, auch Skill-Namen, bleiben)
//   - Launcher wiki → brain (neuer Launcher), Skill-Stubs init/ingest/query/wiki-* → brain-* (alte Stub-Ordner weg)
//   - .gitignore: Standard-Inhalt (inkl. IDE-Ignores), .wiki/ → .brain/, eigene Zeilen bleiben erhalten;
//     .gitattributes: fehlend → Vorlage (raw/** unter Git LFS, ADR 0003, Ticket #199), vorhanden → unberührt;
//     AGENTS.md: fehlend → Vorlage, unverändert alt → Vorlage, sonst unberührt
//   - lokaler Ordner .wiki/ → .brain/ (nicht versioniert, daher nicht Teil des Commits)
// Nicht angefasst: raw/, protokoll/, Werte in Seiten, alles andere im Brain.
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { KONFIGURATION, KONFIGURATION_FORMAT_1 } from "../brain.ts";
import { GITATTRIBUTES } from "../gitattributes.ts";
import { GITIGNORE_ZEILEN } from "../gitignore.ts";
import { erzeugeStubs, LINK_ORDNER, linkPfad, stubPfad } from "../skills.ts";
import { CONTENT } from "../wurzel.ts";

const LAUNCHER = fileURLToPath(new URL("../../launcher/brain", import.meta.url));
const VORLAGE_AGENTS = fileURLToPath(new URL("../../vorlage/AGENTS.md", import.meta.url));
/** Vorlage-AGENTS.md, wie ein Brain im Format 1 sie trägt (eingefroren): nur sie wird ersetzt. */
const AGENTS_FORMAT_1 = fileURLToPath(new URL("./format-1-agents.md", import.meta.url));

const LAUNCHER_FORMAT_1 = "wiki";
const LOKAL_FORMAT_1 = ".wiki";
const LOKAL = ".brain";
/** Skill-Namen des Formats 1 → Namen im Format 2. */
const SKILLS: Record<string, string> = {
  init: "brain-ziel",
  ingest: "brain-ingest",
  query: "brain-query",
  "wiki-anlegen": "brain-anlegen",
  "wiki-arc42": "brain-arc42",
  "wiki-lint": "brain-lint",
  "wiki-retro": "brain-retro",
};

export type Schrittergebnis = {
  /** Geänderte, neue und entfernte Dateien (versioniert), relativ zur Wurzel, mit "/" getrennt. */
  dateien: string[];
  /** Hinweise für die Kuratierenden (etwas blieb bewusst unberührt). */
  hinweise: string[];
};

function markdownDateien(ordner: string, praefix: string): string[] {
  if (!existsSync(ordner)) return [];
  return readdirSync(ordner, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return markdownDateien(join(ordner, e.name), `${praefix}${e.name}/`);
    return e.name.endsWith(".md") ? [`${praefix}${e.name}`] : [];
  });
}

/** Leerraum innerhalb einer Zeile (wie \s ohne Zeilenumbruch). */
const LEERRAUM_IN_ZEILE = /^[^\S\r\n]$/;

/** Ende des Präfixes „Leerraum, optional „- ““ vor x-wiki- am Zeilenanfang; -1, wenn kein x-wiki- folgt. */
function praefixEnde(zeile: string): number {
  let i = 0;
  while (i < zeile.length && LEERRAUM_IN_ZEILE.test(zeile[i] as string)) i++;
  if (zeile[i] === "-") {
    let j = i + 1;
    while (j < zeile.length && LEERRAUM_IN_ZEILE.test(zeile[j] as string)) j++;
    if (j > i + 1) i = j;
  }
  return zeile.startsWith("x-wiki-", i) ? i : -1;
}

/** x-wiki- am Zeilenanfang durch x-brain- ersetzen; Zeilen wie im mehrzeiligen Modus getrennt (auch durch \u2028). */
function umbenennenZeilen(text: string): string {
  return text
    .split(/(\r\n|[\r\n\u2028\u2029])/)
    .map((teil, k) => {
      if (k % 2 === 1) return teil;
      const i = praefixEnde(teil);
      return i < 0 ? teil : `${teil.slice(0, i)}x-brain-${teil.slice(i + "x-wiki-".length)}`;
    })
    .join("");
}

/** Benennt die Felder im Frontmatter um; Text außerhalb des Frontmatters bleibt, wie er ist. */
function felderUmbenennen(text: string): string {
  // Das schließende „---“ steht am Zeilenanfang; \r? nur am Zeilenende davor, nicht im Muster des Inhalts
  // (sonst überlappen sich beide, was die Engine bei langem Frontmatter ausbremst).
  const treffer = /^---\r?\n[\s\S]*?\n---(?=\r?\n|$)/.exec(text);
  if (!treffer) return text;
  const neu = umbenennenZeilen(treffer[0]);
  return neu + text.slice(treffer[0].length);
}

function konfigurationUmstellen(wurzel: string, geaendert: string[]): void {
  const alt = join(wurzel, KONFIGURATION_FORMAT_1);
  const konfig = JSON.parse(readFileSync(alt, "utf8")) as Record<string, unknown>;
  const { format: _format, ...rest } = konfig;
  const neu = { format: 2, "engine-quelle": "", ...rest };
  writeFileSync(join(wurzel, KONFIGURATION), `${JSON.stringify(neu, null, 2)}\n`);
  rmSync(alt);
  geaendert.push(KONFIGURATION_FORMAT_1, KONFIGURATION);
}

function istAlterStub(ordner: string, name: string): boolean {
  const pfad = join(ordner, name);
  if (lstatSync(pfad).isSymbolicLink()) return true;
  const anleitung = join(pfad, "SKILL.md");
  return existsSync(anleitung) && readFileSync(anleitung, "utf8").includes(`./${LAUNCHER_FORMAT_1} skill ${name}`);
}

function stubsUmstellen(wurzel: string, geaendert: string[]): void {
  const ordner = join(wurzel, LINK_ORDNER);
  for (const alt of Object.keys(SKILLS)) {
    if (existsSync(join(ordner, alt)) && istAlterStub(ordner, alt)) {
      rmSync(join(ordner, alt), { recursive: true });
      geaendert.push(`${LINK_ORDNER}/${alt}`);
    }
  }
  for (const name of erzeugeStubs(wurzel).geschrieben) geaendert.push(stubPfad(name), linkPfad(name));
}

function gitignoreUmstellen(wurzel: string, geaendert: string[]): void {
  const pfad = join(wurzel, ".gitignore");
  const bisher = existsSync(pfad) ? readFileSync(pfad, "utf8") : "";
  const ende = bisher.endsWith("\n") ? -1 : undefined;
  const zeilen = bisher === "" ? [] : bisher.split("\n").slice(0, ende);
  const umbenannt = zeilen.map((z) => (z === `${LOKAL_FORMAT_1}/` ? `${LOKAL}/` : z));
  const standard = new Set(GITIGNORE_ZEILEN.filter((z) => z !== ""));
  // Eigene Zeilen bleiben erhalten und rutschen hinter den Standard-Block; Doppelte entfallen.
  const eigene = umbenannt.filter((z) => z !== "" && !standard.has(z));
  const neu = [...GITIGNORE_ZEILEN, ...eigene].join("\n") + "\n";
  if (neu !== bisher) {
    writeFileSync(pfad, neu);
    geaendert.push(".gitignore");
  }
}

/** Legt die .gitattributes der Vorlage an, wenn sie fehlt; eine vorhandene bleibt unberührt (Spec #195, Ticket #199). */
function gitattributesAnlegen(wurzel: string, geaendert: string[]): void {
  const pfad = join(wurzel, ".gitattributes");
  if (existsSync(pfad)) return;
  writeFileSync(pfad, GITATTRIBUTES);
  geaendert.push(".gitattributes");
}

function agentsUmstellen(wurzel: string, geaendert: string[], hinweise: string[]): void {
  const pfad = join(wurzel, "AGENTS.md");
  const vorlage = readFileSync(VORLAGE_AGENTS, "utf8");
  if (!existsSync(pfad) || readFileSync(pfad, "utf8") === readFileSync(AGENTS_FORMAT_1, "utf8")) {
    writeFileSync(pfad, vorlage);
    geaendert.push("AGENTS.md");
  } else if (readFileSync(pfad, "utf8") !== vorlage) {
    hinweise.push(
      "AGENTS.md ist angepasst und blieb unberührt: bitte Befehls- und Dateinamen von Hand auf ./brain, " +
        "brain-konfig.json und .brain/ umstellen (Vorlage: llm-wiki/vorlage/AGENTS.md im Engine-Klon).",
    );
  }
}

/** Führt den Schritt aus; die Brain-Wurzel muss im Format 1 vorliegen. */
export function format1Nach2(wurzel: string): Schrittergebnis {
  const geaendert: string[] = [];
  const hinweise: string[] = [];

  konfigurationUmstellen(wurzel, geaendert);

  for (const datei of markdownDateien(join(wurzel, CONTENT), `${CONTENT}/`)) {
    const pfad = join(wurzel, datei);
    const alt = readFileSync(pfad, "utf8");
    const neu = felderUmbenennen(alt);
    if (neu !== alt) {
      writeFileSync(pfad, neu);
      geaendert.push(datei);
    }
  }

  writeFileSync(join(wurzel, "brain"), readFileSync(LAUNCHER, "utf8"));
  chmodSync(join(wurzel, "brain"), 0o755);
  geaendert.push("brain");
  if (existsSync(join(wurzel, LAUNCHER_FORMAT_1))) {
    rmSync(join(wurzel, LAUNCHER_FORMAT_1));
    geaendert.push(LAUNCHER_FORMAT_1);
  }

  stubsUmstellen(wurzel, geaendert);
  gitignoreUmstellen(wurzel, geaendert);
  gitattributesAnlegen(wurzel, geaendert);
  agentsUmstellen(wurzel, geaendert, hinweise);

  if (existsSync(join(wurzel, LOKAL_FORMAT_1)) && !existsSync(join(wurzel, LOKAL))) {
    mkdirSync(dirname(join(wurzel, LOKAL)), { recursive: true });
    renameSync(join(wurzel, LOKAL_FORMAT_1), join(wurzel, LOKAL));
  }

  return { dateien: [...new Set(geaendert)].sort((a, b) => a.localeCompare(b)), hinweise };
}
