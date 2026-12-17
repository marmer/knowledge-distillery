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
    const seitenJeFassung = new Map<string, Set<string>>();
    for (const seite of seiten.filter(istInhaltsseite)) {
      const sources = seite.frontmatter?.sources;
      if (!Array.isArray(sources)) continue; // meldet die Regel frontmatter
      for (const quelle of sources) {
        const resource = (quelle as { resource?: unknown } | null)?.resource;
        if (typeof resource !== "string" || MIT_SCHEMA.test(resource)) continue;
        const pfad = resource.replace(/^\/+/, "");
        if (!offen.has(pfad)) continue;
        const betroffen = seitenJeFassung.get(pfad) ?? new Set<string>();
        betroffen.add(seite.datei);
        seitenJeFassung.set(pfad, betroffen);
      }
    }
    // Ein Befund je Fassung, nicht je Beleg: ein Buch erzeugte sonst hunderte gleichlautende Befunde.
    const befunde: Befund[] = [...seitenJeFassung].map(([pfad, betroffen]) => {
      const namen = [...betroffen];
      const zeigen = namen.slice(0, 3).join(", ");
      const rest = namen.length > 3 ? ` und ${namen.length - 3} weitere` : "";
      return {
        regel: "fassung-committet",
        datei: pfad,
        meldung: `Fassung ist nicht versioniert (untracked), genannt in ${namen.length} Seite(n) (${zeigen}${rest}); mit git add aufnehmen und committen`,
      };
    });
    return befunde;
  },
};
