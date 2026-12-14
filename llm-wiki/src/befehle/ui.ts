// ./brain ui <name> [--env]: Plan für den Oberflächen-Start eines Brains aus der Registry (ADR 0007).
// Mischt Engine-Standard und Brain-Konfiguration, schreibt die Quartz-Konfiguration des Brains nach
// .brain/ui/<name>/ und gibt den Plan als JSON (oder mit --env als Shell-Zuweisungen) aus. Docker startet
// ./startBrainUI.sh start <name>; die Oberfläche hängt Inhalt und Konfiguration nur lesend ein.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { oeffne } from "../brain.ts";
import { mischeOberflaeche, quartzKonfiguration, shellZuweisungen, standardOberflaeche } from "../oberflaeche.ts";
import { ladeRegistry } from "../registry.ts";
import { ENGINE } from "../wurzel.ts";

const BASIS = join(ENGINE, "brain-ui", "quartz.config.yaml");

export function ui(_wurzel: string, argumente: string[]): number {
  const env = argumente.includes("--env");
  const rest = argumente.filter((a) => a !== "--env");
  const [name] = rest;
  if (!name || rest.length !== 1) throw new Abbruch("Aufruf: ./brain ui <name> [--env]");

  const registry = ladeRegistry();
  const eintrag = registry.brains.find((b) => b.name === name);
  if (!eintrag) {
    const bekannt = registry.brains.map((b) => b.name).join(", ") || "(keine)";
    throw new Abbruch(`Unbekanntes Brain: ${name}. In der Registry: ${bekannt}.`, 1);
  }
  const brain = oeffne(eintrag.wurzel, "lesen");
  if ("grund" in brain) throw new Abbruch(`Brain ${name} abgelehnt: ${brain.grund}`, 1);

  let oberflaeche: ReturnType<typeof mischeOberflaeche>;
  try {
    oberflaeche = mischeOberflaeche(standardOberflaeche(name), brain.konfiguration);
  } catch (fehler) {
    throw new Abbruch(`Brain ${name}: ${(fehler as Error).message}`, 1);
  }

  const ordner = join(ENGINE, ".brain", "ui", name);
  mkdirSync(ordner, { recursive: true });
  const konfiguration = join(ordner, "quartz.config.yaml");
  writeFileSync(konfiguration, quartzKonfiguration(readFileSync(BASIS, "utf8"), oberflaeche));

  const plan = {
    name,
    ...oberflaeche,
    projekt: `brain-ui-${name}`,
    inhalt: join(eintrag.wurzel, "content"),
    konfiguration,
  };
  if (env) {
    console.log(
      shellZuweisungen({
        BRAIN_UI_PORT: plan.port,
        BRAIN_UI_WS_PORT: plan.wsPort,
        BRAIN_UI_PROJEKT: { roh: plan.projekt },
        BRAIN_UI_CONTENT: plan.inhalt,
        BRAIN_UI_CONFIG: plan.konfiguration,
      }),
    );
  } else {
    console.log(JSON.stringify(plan, null, 2));
  }
  return 0;
}
