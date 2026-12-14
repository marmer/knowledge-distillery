// Regel: Eine in sources genannte lokale Fassung muss versioniert sein (git).
// Hintergrund: Im Wichtig-Paket blieb eine Fassung untracked zurück, die Quellenseite war committet –
// der Ingest galt als fertig, die Fassung fehlte im Commit (Retro 2026-12-10, Befund P1 in MR 435).
// Gestagte Dateien gelten als versioniert (der Commit holt sie nach); ohne Git-Repository entfällt die Regel.
import { spawnSync } from "node:child_process";
import type { Befund, Regel } from "../regel.ts";
import { istInhaltsseite } from "../../wiki/seiten.ts";

const MIT_SCHEMA = /^[a-z][a-z0-9+.-]*:/i;

export const fassungCommittet: Regel = {
  name: "fassung-committet",
  pruefe({ wurzel, seiten }) {
    if (spawnSync("git", ["-C", wurzel, "rev-parse", "--git-dir"]).status !== 0) return [];
    const untracked = spawnSync("git", ["-C", wurzel, "ls-files", "-z", "--others", "--exclude-standard"], {
      encoding: "utf8",
    });
    if (untracked.status !== 0) return [];
    const offen = new Set(untracked.stdout.split("\0").filter(Boolean));
    if (offen.size === 0) return [];
    const befunde: Befund[] = [];
    for (const seite of seiten.filter(istInhaltsseite)) {
      const sources = seite.frontmatter?.sources;
      if (!Array.isArray(sources)) continue; // meldet die Regel frontmatter
      sources.forEach((quelle, i) => {
        const resource = (quelle as { resource?: unknown } | null)?.resource;
        if (typeof resource !== "string" || MIT_SCHEMA.test(resource)) return;
        const pfad = resource.replace(/^\/+/, "");
        if (offen.has(pfad)) {
          befunde.push({
            regel: "fassung-committet",
            datei: seite.datei,
            meldung: `sources[${i}].resource ist nicht versioniert (untracked): ${pfad}; mit git add aufnehmen und committen`,
          });
        }
      });
    }
    return befunde;
  },
};
