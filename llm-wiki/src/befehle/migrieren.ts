// ./brain migrieren: hebt ein Brain im Versionsfenster auf das aktuelle Format (ADR 0007).
// Ausdrücklich, nie automatisch; genau ein normaler Commit im Brain-Repo, damit man ihn prüfen und rückgängig
// machen kann. Läuft nur auf einem sauberen Arbeitsbaum, damit der Commit allein die Migration enthält.
// Schlägt ein Schritt fehl, wird der Arbeitsbaum auf den Stand vor der Migration zurückgesetzt: versionierte Dateien
// per reset, neue Dateien der Migration werden entfernt. Unversionierte Dateien, die vorher schon da waren (etwa in
// .brain/, das der Sauberkeitstest ausnimmt), bleiben unangetastet; ein pauschales `git clean` löschte sie.
import { execFileSync } from "node:child_process";
import { realpathSync, rmdirSync, rmSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { AKTUELLE_FORMAT_VERSION, oeffne } from "../brain.ts";
import { migriere } from "../format.ts";
import { ENGINE } from "../wurzel.ts";

/** Git im Brain; ohne eingerichtete Identität (etwa im Container) schreibt die Migration unter einer festen. */
function git(wurzel: string, ...argumente: string[]): string {
  const identitaet = ["name", "email"].every((k) => gitWert(wurzel, `user.${k}`) !== "")
    ? []
    : ["-c", "user.name=brain migrieren", "-c", "user.email=brain@localhost"];
  return execFileSync("git", ["-C", wurzel, ...identitaet, ...argumente], { encoding: "utf8" });
}

function gitWert(wurzel: string, schluessel: string): string {
  try {
    return execFileSync("git", ["-C", wurzel, "config", "--get", schluessel], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

/** Unversionierte, nicht ignorierte Dateien (relativ zur Wurzel). */
function unversioniert(wurzel: string): string[] {
  return git(wurzel, "ls-files", "--others", "--exclude-standard", "-z").split("\0").filter(Boolean);
}

/** Entfernt die Dateien, die seit `vorher` unversioniert dazugekommen sind, samt leer gewordener Ordner. */
function entferneNeue(wurzel: string, vorher: Set<string>): void {
  for (const datei of unversioniert(wurzel).filter((d) => !vorher.has(d))) {
    rmSync(join(wurzel, datei), { force: true });
    for (let ordner = dirname(datei); ordner !== "."; ordner = dirname(ordner)) {
      try {
        rmdirSync(join(wurzel, ordner));
      } catch {
        break;
      }
    }
  }
}

export function migrieren(wurzel: string, argumente: string[]): number {
  if (argumente.length > 0) throw new Abbruch("Aufruf: ./brain migrieren (im Brain, ohne Argumente)");
  const imEngineKlon = relative(ENGINE, wurzel);
  if (imEngineKlon === "" || !imEngineKlon.startsWith("..")) {
    throw new Abbruch(
      `Die Engine selbst (${ENGINE}) ist kein Brain und wird nicht migriert. Bitte im Brain-Repo aufrufen ` +
        "(BRAIN_WURZEL=<brain> <engine>/brain migrieren, solange das Brain noch einen Launcher des alten Formats trägt).",
    );
  }
  const brain = oeffne(wurzel, "lesen");
  if ("grund" in brain) throw new Abbruch(`Brain abgelehnt: ${brain.grund}`, 1);
  if (brain.format === AKTUELLE_FORMAT_VERSION) {
    console.log(`Das Brain hat schon das aktuelle Format ${AKTUELLE_FORMAT_VERSION}: nichts zu tun.`);
    return 0;
  }

  let wurzelGit: string;
  try {
    wurzelGit = realpathSync(git(wurzel, "rev-parse", "--show-toplevel").trim());
  } catch {
    throw new Abbruch(`${wurzel} ist kein Git-Repo: die Migration erzeugt einen Commit und braucht eines.`);
  }
  if (wurzelGit !== realpathSync(wurzel)) {
    throw new Abbruch(`${wurzel} ist nicht die Wurzel eines Git-Repos (das Repo liegt in ${wurzelGit}).`);
  }
  if (git(wurzel, "status", "--porcelain", "--", ".", ":!.brain").trim() !== "") {
    throw new Abbruch(
      "Es gibt ungesicherte Änderungen im Brain. Bitte erst committen: die Migration erzeugt genau einen Commit, der nur sie enthalten soll.",
    );
  }

  const vorherUnversioniert = new Set(unversioniert(wurzel));
  let ergebnis: ReturnType<typeof migriere>;
  try {
    ergebnis = migriere(wurzel, brain.format);
    git(wurzel, "add", "-A");
    git(
      wurzel,
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "--quiet",
      "-m",
      `Brain auf Format ${AKTUELLE_FORMAT_VERSION} migrieren (von Format ${brain.format})`,
    );
  } catch (fehler) {
    git(wurzel, "reset", "--hard", "--quiet", "HEAD");
    entferneNeue(wurzel, vorherUnversioniert);
    throw new Abbruch(`Migration fehlgeschlagen, der Arbeitsbaum ist zurückgesetzt: ${(fehler as Error).message}`, 1);
  }

  console.log(
    JSON.stringify(
      {
        von: brain.format,
        nach: AKTUELLE_FORMAT_VERSION,
        schritte: ergebnis.schritte,
        dateien: ergebnis.dateien,
        commit: git(wurzel, "rev-parse", "--short", "HEAD").trim(),
        hinweise: ergebnis.hinweise,
      },
      null,
      2,
    ),
  );
  return 0;
}
