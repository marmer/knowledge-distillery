// Skill-Katalog (ADR 0007): Die Engine hält die vollständigen Skill-Anleitungen (llm-wiki/skills/<name>/);
// ein Brain trägt nur Stubs (Name, Beschreibung, Verweis auf den Befehl) und eigene Skills daneben.
// Wie in der Engine liegt der Stub als echte Datei unter .agents/skills/<name>/SKILL.md (Quelle für alle Agenten),
// und .claude/skills/<name> ist ein Softlink ../../.agents/skills/<name> darauf (für Claude Code).
// Interface: katalog(), skillAnleitung(name), erzeugeStubs(wurzel), stubBefunde(wurzel).
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Abbruch } from "./abbruch.ts";

/** Ordner der Engine-Skills (Quelle der Anleitungen). */
const KATALOG = fileURLToPath(new URL("../skills/", import.meta.url));
/** Quelle der Stubs im Brain (echte Dateien); eigene Brain-Skills liegen als weitere Unterordner daneben. */
export const STUB_ORDNER = ".agents/skills";
/** Ordner der Softlinks auf die Stubs (für Claude Code); eigene Brain-Skills liegen hier ebenfalls daneben. */
export const LINK_ORDNER = ".claude/skills";
const ANLEITUNG = "SKILL.md";
/** Befehl, auf den die Stubs verweisen. */
const BEFEHL = "./brain";

/** Namen aller Engine-Skills, sortiert. */
export function katalog(ordner: string = KATALOG): string[] {
  return readdirSync(ordner, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(ordner, e.name, ANLEITUNG)))
    .map((e) => e.name)
    .sort();
}

function dateienUnter(ordner: string, praefix = ""): string[] {
  return readdirSync(ordner, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((e) =>
      e.isDirectory() ? dateienUnter(join(ordner, e.name), `${praefix}${e.name}/`) : [`${praefix}${e.name}`],
    );
}

/** Anleitung des Skills, gefolgt von seinen Hilfsdateien (je mit Kopfzeile „Hilfsdatei: <Pfad>“). */
export function skillAnleitung(name: string, ordner: string = KATALOG): string {
  if (!katalog(ordner).includes(name)) {
    throw new Abbruch(`Unbekannter Skill: ${name}. Bekannt: ${katalog(ordner).join(", ")}.`);
  }
  const wurzel = join(ordner, name);
  let text = readFileSync(join(wurzel, ANLEITUNG), "utf8");
  for (const datei of dateienUnter(wurzel).filter((d) => d !== ANLEITUNG)) {
    text += `\n--- Hilfsdatei: ${datei} ---\n${readFileSync(join(wurzel, datei), "utf8")}`;
  }
  return text;
}

function beschreibung(name: string, ordner: string): string {
  const quelle = readFileSync(join(ordner, name, ANLEITUNG), "utf8");
  const treffer = /^description:(.*)$/m.exec(quelle);
  const wert = treffer?.[1]?.replace(/^[ \t]+/, "");
  if (!wert) throw new Error(`Skill ${name}: Feld description fehlt in ${ANLEITUNG}`);
  return wert;
}

/** Soll-Inhalt des Stubs: nur Name, Beschreibung und der Verweis auf den Befehl. */
export function stubInhalt(name: string, ordner: string = KATALOG): string {
  return (
    `---\nname: ${name}\ndescription: ${beschreibung(name, ordner)}\n---\n\n` +
    `Die Anleitung liegt in der Engine. Führe \`${BEFEHL} skill ${name}\` aus und folge der Ausgabe.\n`
  );
}

export const stubPfad = (name: string): string => `${STUB_ORDNER}/${name}/${ANLEITUNG}`;
/** Pfad des Softlinks auf den Stub-Ordner des Skills. */
export const linkPfad = (name: string): string => `${LINK_ORDNER}/${name}`;
/** Ziel des Softlinks, relativ zum Ordner des Links. */
export const linkZiel = (name: string): string => `../../${STUB_ORDNER}/${name}`;

/** Der Pfad ist ein Softlink mit genau dem Soll-Ziel. */
function linktAufStub(pfad: string, name: string): boolean {
  try {
    return lstatSync(pfad).isSymbolicLink() && readlinkSync(pfad) === linkZiel(name);
  } catch {
    return false;
  }
}

const gibtEs = (pfad: string): boolean => {
  try {
    lstatSync(pfad);
    return true;
  } catch {
    return false;
  }
};

/**
 * Schreibt fehlende und veraltete Stubs und stellt die Softlinks her; ein bisheriger echter Ordner (alter
 * Stub) unter .claude/skills/<Katalogname> wird durch den Link ersetzt. Aktuelle Stubs und Ordner fremder
 * (Brain-eigener) Skills bleiben unangetastet.
 */
export function erzeugeStubs(wurzel: string): { geschrieben: string[]; unveraendert: string[] } {
  const geschrieben: string[] = [];
  const unveraendert: string[] = [];
  for (const name of katalog()) {
    let geaendert = false;
    const pfad = join(wurzel, stubPfad(name));
    const soll = stubInhalt(name);
    if (!existsSync(pfad) || readFileSync(pfad, "utf8") !== soll) {
      mkdirSync(dirname(pfad), { recursive: true });
      writeFileSync(pfad, soll);
      geaendert = true;
    }
    const link = join(wurzel, linkPfad(name));
    if (!linktAufStub(link, name)) {
      if (gibtEs(link)) rmSync(link, { recursive: true, force: true });
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(linkZiel(name), link);
      geaendert = true;
    }
    (geaendert ? geschrieben : unveraendert).push(name);
  }
  return { geschrieben, unveraendert };
}

export type StubBefund = { datei: string; meldung: string };

/**
 * Fehlende oder veraltete Stubs und fehlende oder falsche Softlinks. Ein Brain ohne Stub- und Link-Ordner gilt als
 * noch nicht eingerichtet und bleibt still (so melden Brains ohne Stubs, etwa in Tests, keine Befunde); sobald
 * einer der Ordner existiert, gilt der Katalog.
 */
export function stubBefunde(wurzel: string): StubBefund[] {
  if (!existsSync(join(wurzel, STUB_ORDNER)) && !existsSync(join(wurzel, LINK_ORDNER))) return [];
  const befunde: StubBefund[] = [];
  for (const name of katalog()) {
    const pfad = join(wurzel, stubPfad(name));
    if (!existsSync(pfad)) {
      befunde.push({ datei: stubPfad(name), meldung: `Stub für Skill ${name} fehlt; ./brain stubs ausführen` });
    } else if (readFileSync(pfad, "utf8") !== stubInhalt(name)) {
      befunde.push({ datei: stubPfad(name), meldung: `Stub für Skill ${name} ist veraltet; ./brain stubs ausführen` });
    }
    if (!linktAufStub(join(wurzel, linkPfad(name)), name)) {
      const meldung = gibtEs(join(wurzel, linkPfad(name)))
        ? `${linkPfad(name)} ist kein Softlink auf ${linkZiel(name)}`
        : `Softlink ${linkPfad(name)} auf ${linkZiel(name)} fehlt`;
      befunde.push({ datei: linkPfad(name), meldung: `${meldung}; ./brain stubs ausführen` });
    }
  }
  return befunde;
}
