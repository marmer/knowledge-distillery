// Gemeinsame Form von ./brain pruefen und ./brain hinweise: Seiten laden, alle Auswertungen
// anwenden, auf die angegebenen Seiten einschränken und die Funde als JSON-Liste ausgeben.
// Mit --geaendert nur auf Seiten, die sich seit dem letzten Commit geändert haben (oder neu sind).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { neuerLaufspeicher } from "../auszug/stellen.ts";
import { CONTENT } from "../wurzel.ts";
import type { Befund, Wiki } from "../pruefen/regel.ts";
import { excelZeilen } from "./excel-zeilen.ts";
import { ladeSeiten } from "./seiten.ts";

export type Auswertung = (wiki: Wiki) => Befund[] | Promise<Befund[]>;

const AUSGESCHLOSSEN = new Set([".git", ".brain", "node_modules"]);

/** Alle Dateien des Brains rekursiv außer .git/.brain/node_modules. */
function sammleDateien(ordner: string): string[] {
  if (!existsSync(ordner)) return [];
  return readdirSync(ordner).flatMap((name) => {
    if (AUSGESCHLOSSEN.has(name)) return [];
    const pfad = join(ordner, name);
    return lstatSync(pfad).isDirectory() ? sammleDateien(pfad) : [pfad];
  });
}

/** Hash über alle Brain-Dateien außer .git/.brain; kippt bei jeder Änderung, dann greift der Puffer nicht. */
function inhaltsHash(wurzel: string): string {
  const hash = createHash("sha256");
  for (const pfad of sammleDateien(wurzel).sort((a, b) => a.localeCompare(b))) {
    hash.update(relative(wurzel, pfad));
    // Kaputte Softlinks würden readFileSync werfen; der Linkziel-Text genügt als Hashbeitrag.
    const info = lstatSync(pfad);
    hash.update(info.isSymbolicLink() ? readlinkSync(pfad) : readFileSync(pfad));
  }
  return hash.digest("hex");
}

type Puffer = { hash: string; laeufe: Record<string, Record<number, Befund[]>> };

function ladePuffer(wurzel: string): Puffer | null {
  const pfad = join(wurzel, ".brain", "werte-aus-puffer.json");
  if (!existsSync(pfad)) return null;
  try {
    return JSON.parse(readFileSync(pfad, "utf8")) as Puffer;
  } catch {
    return null;
  }
}

function speicherePuffer(wurzel: string, puffer: Puffer): void {
  const ordner = join(wurzel, ".brain");
  mkdirSync(ordner, { recursive: true });
  writeFileSync(join(ordner, "werte-aus-puffer.json"), JSON.stringify(puffer));
}

function git(wurzel: string, argumente: string[]): { code: number; ausgabe: string[] } {
  const r = spawnSync("git", ["-C", wurzel, ...argumente], { encoding: "utf8" });
  return { code: r.status ?? -1, ausgabe: (r.stdout ?? "").split("\0").filter(Boolean) };
}

/** Dateien unter content/, die seit dem letzten Commit geändert (auch nur vorgemerkt) oder neu sind. */
function geaenderteDateien(wurzel: string): Set<string> {
  if (git(wurzel, ["rev-parse", "--git-dir"]).code !== 0) {
    throw new Abbruch("--geaendert braucht ein Git-Repository (git init, mindestens ein Commit).");
  }
  const ziel = ["--", CONTENT];
  const seitHead = git(wurzel, ["diff", "--name-only", "-z", "--relative", "HEAD", ...ziel]);
  const neu = git(wurzel, ["ls-files", "-z", "--others", "--exclude-standard", ...ziel]);
  // Ohne Commit gibt es keinen Vergleich: dann gelten alle Dateien als neu.
  const alle = seitHead.code === 0 ? [] : git(wurzel, ["ls-files", "-z", "--cached", ...ziel]).ausgabe;
  return new Set([...seitHead.ausgabe, ...neu.ausgabe, ...alle]);
}

/** Gibt die Funde aus (JSON) und liefert sie zurück; `argumente`: Seiten oder --geaendert, leer = alle Seiten. */
export async function werteAus(
  wurzel: string,
  argumente: string[],
  auswertungen: Auswertung[],
  pufferName?: string,
): Promise<Befund[]> {
  const optionen = argumente.filter((a) => a.startsWith("--"));
  const unbekannt = optionen.filter((o) => o !== "--geaendert");
  if (unbekannt.length > 0) throw new Abbruch(`Unbekannte Option: ${unbekannt.join(" ")}`);
  const seiten = argumente.filter((a) => !a.startsWith("--"));
  const geaendert = optionen.length > 0;
  if (geaendert && seiten.length > 0) throw new Abbruch("--geaendert lässt sich nicht mit Seitenangaben verbinden.");

  const alleSeiten = ladeSeiten(wurzel);
  // Ein Lauf: Auszüge und Klartext gelten nur für diese Auswertung (kein Zwischenspeicher über Läufe hinweg).
  const wiki: Wiki = { wurzel, seiten: alleSeiten, lauf: neuerLaufspeicher(wurzel, excelZeilen(alleSeiten)) };
  const auswahl = geaendert ? geaenderteDateien(wurzel) : new Set(seiten.map((a) => a.replace(/^\.\//, "")));
  const alle = !geaendert && auswahl.size === 0;
  let funde: Befund[];
  if (alle && pufferName) {
    // Vollauf über alle Seiten: Befunde je Auswertung und Befehl über einen Inhalts-Hash puffern, damit
    // ein unverändertes Brain ohne erneutes Regel-Rechnen auskommt. Bei Seitenauswahl/--geaendert nie cachen.
    const hash = inhaltsHash(wurzel);
    const puffer = ladePuffer(wurzel);
    const gecacht = puffer?.hash === hash ? puffer.laeufe[pufferName] : undefined;
    if (gecacht && auswertungen.every((_, i) => gecacht[i])) {
      funde = auswertungen.flatMap((_, i) => gecacht[i]);
    } else {
      const proAuswertung = await Promise.all(auswertungen.map(async (a) => a(wiki)));
      funde = proAuswertung.flat();
      const vorher = puffer ?? { hash, laeufe: {} };
      speicherePuffer(wurzel, {
        hash,
        laeufe: { ...vorher.laeufe, [pufferName]: Object.fromEntries(proAuswertung.map((f, i) => [i, f])) },
      });
    }
  } else {
    funde = (await Promise.all(auswertungen.map(async (a) => a(wiki))))
      .flat()
      .filter((f) => alle || auswahl.has(f.datei));
  }
  console.log(JSON.stringify(funde, null, 2));
  return funde;
}
