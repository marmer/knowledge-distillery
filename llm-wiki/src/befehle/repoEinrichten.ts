// ./brain repo-einrichten: holt den Repo-Schritt von anlegen nach (git init -b main, Startcommit), z. B. nachdem Git
// eingerichtet wurde. Idempotent: hat das Brain schon Commits, ist nichts zu tun.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { KONFIGURATION } from "../brain.ts";
import { richteRepoEin } from "../startrepo.ts";

export function repoEinrichten(wurzel: string, argumente: string[]): number {
  if (argumente.length > 0) throw new Abbruch("Aufruf: ./brain repo-einrichten (im Brain)");
  if (!existsSync(join(wurzel, KONFIGURATION))) {
    throw new Abbruch(`${wurzel} ist kein Brain (${KONFIGURATION} fehlt).`);
  }
  const ergebnis = richteRepoEin(wurzel);
  console.log(JSON.stringify({ git: ergebnis }, null, 2));
  if (!ergebnis.vorhanden) {
    console.error(
      "Git ist auf diesem Rechner nicht vorhanden; bitte einrichten und ./brain repo-einrichten erneut aufrufen.",
    );
  }
  return 0;
}
