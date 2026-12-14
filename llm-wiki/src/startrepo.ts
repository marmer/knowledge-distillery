// Repo-Schritt eines neuen Brains (#384): git init -b main und ein Startcommit mit dem, was das Layout schreibt.
// Gemeinsam für ./brain anlegen und ./brain repo-einrichten (holt den Schritt nach, wenn Git beim Anlegen fehlte).
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

export type GitErgebnis = { vorhanden: false } | { vorhanden: true; init: boolean; commit: string; nichtsZuTun?: true };

/** Git auf dem Rechner des Aufrufers: der Launcher meldet es über BRAIN_GIT (ja|nein); ohne Meldung zählt das lokale git. */
export function gitVorhanden(): boolean {
  if (process.env.BRAIN_GIT === "nein") return false;
  if (process.env.BRAIN_GIT === "ja") return true;
  try {
    execFileSync("git", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function gitWert(wurzel: string, schluessel: string): string {
  try {
    return execFileSync("git", ["-C", wurzel, "config", "--get", schluessel], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

/** Git im Brain; ohne Identität (Umgebung des Launchers oder Konfiguration) schreibt der Befehl unter einer festen. */
function git(wurzel: string, ...argumente: string[]): string {
  const identitaet = ["name", "email"].every((k) => gitWert(wurzel, `user.${k}`) !== "")
    ? []
    : ["-c", "user.name=brain anlegen", "-c", "user.email=brain@localhost"];
  return execFileSync("git", ["-C", wurzel, ...identitaet, ...argumente], { encoding: "utf8" });
}

/** Ein Repo ohne Commit (frisch initialisiert oder leer geklont). */
export function istLeeresRepo(wurzel: string): boolean {
  if (!existsSync(join(wurzel, ".git"))) return false;
  try {
    execFileSync("git", ["-C", wurzel, "rev-parse", "--verify", "--quiet", "HEAD"], { stdio: "ignore" });
    return false;
  } catch {
    return true;
  }
}

/** Legt das Repo an (falls nötig) und den Startcommit; hat das Brain schon Commits, ist nichts zu tun. Ohne Hooks. */
export function richteRepoEin(wurzel: string): GitErgebnis {
  if (!gitVorhanden()) return { vorhanden: false };
  const hatRepo = existsSync(join(wurzel, ".git"));
  if (hatRepo && !istLeeresRepo(wurzel)) {
    return {
      vorhanden: true,
      init: false,
      commit: git(wurzel, "rev-parse", "--short", "HEAD").trim(),
      nichtsZuTun: true,
    };
  }
  if (!hatRepo) git(wurzel, "init", "--quiet", "-b", "main");
  else git(wurzel, "symbolic-ref", "HEAD", "refs/heads/main");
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
    "Brain angelegt",
  );
  return { vorhanden: true, init: !hatRepo, commit: git(wurzel, "rev-parse", "--short", "HEAD").trim() };
}
