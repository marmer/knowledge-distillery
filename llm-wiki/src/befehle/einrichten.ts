// ./brain einrichten (ADR 0007): richtet das Brain auf diesem Rechner ein. Der Launcher des Brains ruft es
// mit der Brain-Wurzel in BRAIN_WURZEL auf. Die Engine schreibt .brain/engine.yaml (typ: pfad, pfad: <Engine>),
// trägt die Datei in die .gitignore des Brains ein und erzeugt die Skill-Stubs.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { oeffne } from "../brain.ts";
import { portArgument, registriere } from "../registry.ts";
import { erzeugeStubs } from "../skills.ts";
import { ENGINE } from "../wurzel.ts";

/** Engine-Datei im Brain: ignoriert und rechnerspezifisch. */
export const ENGINE_DATEI = ".brain/engine.yaml";
const IGNORIERT = ".brain/";

/** `alt`: Ort der Registry aus der Zeit vor ADR 0008 (Standard: im Engine-Klon); Tests nennen einen eigenen Ort. */
export function einrichten(wurzel: string, argumente: string[], alt?: string): number {
  const aufruf = "Aufruf: ./brain einrichten [--name <name>] [--port <port>] (über den Launcher des Brains)";
  const werte: Record<string, string> = {};
  for (let i = 0; i < argumente.length; i += 2) {
    const option = argumente[i] as string;
    const wert = argumente[i + 1];
    if ((option !== "--name" && option !== "--port") || !wert || option in werte) throw new Abbruch(aufruf);
    werte[option] = wert;
  }
  const portWunsch = werte["--port"] === undefined ? undefined : portArgument(werte["--port"]);
  const brain = oeffne(wurzel, "schreiben");
  if ("grund" in brain) throw new Abbruch(`Brain abgelehnt: ${brain.grund}`, 1);
  registriere(wurzel, werte["--name"], true, alt, portWunsch); // belegter Name oder kaputte Registry: vor dem Einrichten ablehnen

  mkdirSync(join(wurzel, ".brain"), { recursive: true });
  writeFileSync(join(wurzel, ENGINE_DATEI), `typ: pfad\npfad: ${ENGINE}\n`);

  const ignorieren = join(wurzel, ".gitignore");
  const bisher = existsSync(ignorieren) ? readFileSync(ignorieren, "utf8") : "";
  if (!bisher.split("\n").includes(IGNORIERT)) {
    appendFileSync(ignorieren, `${bisher === "" || bisher.endsWith("\n") ? "" : "\n"}${IGNORIERT}\n`);
  }

  const stubs = erzeugeStubs(wurzel);
  console.log(
    `Eingerichtet: Engine ${ENGINE}; Stubs geschrieben: ${stubs.geschrieben.length}, unverändert: ${stubs.unveraendert.length}.`,
  );
  const registry = registriere(wurzel, werte["--name"], false, alt, portWunsch);
  if (registry.portHinweis) console.log(registry.portHinweis);
  if (registry.uebernommen) {
    console.log(
      `Registry ${registry.datei}: Einträge aus der bisherigen Registry ${registry.uebernommen} übernommen (ADR 0008).`,
    );
  }
  const bleibt = registry.uebernommen ? "" : " (Eintrag bleibt)";
  console.log(
    registry.status === "neu"
      ? `Registry ${registry.datei}: Brain als „${registry.name}“ eingetragen (Brain-Port ${registry.port}). Oberfläche starten: ${registry.start}`
      : `Registry ${registry.datei}: Brain steht bereits als „${registry.name}“ darin${bleibt}, Brain-Port ${registry.port}. Oberfläche starten: ${registry.start}`,
  );
  return 0;
}
