// Quartz-Adapter des Prozessstarters (Spikes #394, #395): je Brain eine Arbeitskopie des Quartz-Baums aus dem Image
// (ohne node_modules und content, gemeinsames node_modules per Softlink), der Inhalt des Brains per Softlink
// (schreibgeschützt eingehängt, Quartz schreibt nur in die Arbeitskopie), die Konfiguration des Brains hineinkopiert.
// Start direkt mit node (ein einziger Prozess), Bereitschaft = die Seite antwortet auf dem internen Port.
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { prozessStarter } from "./prozess.ts";
import type { Prozessstarter } from "./supervisor.ts";

export type QuartzOrte = {
  /** Quartz-Baum des Images (enthält quartz/bootstrap-cli.mjs und node_modules). */
  baum: string;
  /** Wurzel der Arbeitskopien, beschreibbar. */
  arbeit: string;
};

const NICHT_KOPIEREN = new Set(["node_modules", "content", "public", ".quartz-cache", ".git"]);

/** Obergrenze der Worker-Threads für Parse/Render (docs/cli/build.md: max. 8). */
const CONCURRENCY_OBERGRENZE = 8;

/**
 * Explizites `--concurrency` für den Quartz-Build: min(Kernzahl, 8). Der Default ist unzuverlässig
 * (Quartz-Issue #2784, offen: "builds single-threaded by default"), daher setzen wir ihn selbst.
 */
export function quartzConcurrency(): number {
  return Math.min(cpus().length, CONCURRENCY_OBERGRENZE);
}

export function quartzStarter(orte: QuartzOrte): Prozessstarter {
  const kopie = (name: string) => join(orte.arbeit, name);
  return prozessStarter({
    vorbereiten(brain) {
      const ziel = kopie(brain.name);
      if (!existsSync(join(ziel, "quartz", "bootstrap-cli.mjs"))) {
        mkdirSync(orte.arbeit, { recursive: true });
        cpSync(orte.baum, ziel, {
          recursive: true,
          filter: (quelle) => !NICHT_KOPIEREN.has(quelle.slice(orte.baum.length + 1).split("/")[0] ?? ""),
        });
        symlinkSync(join(orte.baum, "node_modules"), join(ziel, "node_modules"));
      }
      // Inhalt und Konfiguration bei jedem Start frisch: Pfade und Brain-Konfiguration können sich geändert haben.
      rmSync(join(ziel, "content"), { recursive: true, force: true });
      symlinkSync(brain.inhalt, join(ziel, "content"));
      copyFileSync(brain.konfiguration, join(ziel, "quartz.config.yaml"));
      rmSync(join(ziel, "public"), { recursive: true, force: true });
    },
    kommando: (brain, anschluss) => ({
      programm: process.execPath,
      argumente: [
        "--no-deprecation",
        "quartz/bootstrap-cli.mjs",
        "build",
        "--serve",
        "--watch",
        "--port",
        String(anschluss.port),
        "--wsPort",
        String(anschluss.wsPort),
        "--concurrency",
        String(quartzConcurrency()),
      ],
      cwd: kopie(brain.name),
    }),
    bereit: { art: "http", pfad: "/" },
  });
}
