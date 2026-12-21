// Feste Ablageorte im Repo. Alle Pfade in Ausgaben und im Quellenregister sind
// relativ zur Wurzel und mit "/" getrennt.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const RAW = "raw";
export const CONTENT = "content";
/** Unveränderliche Kopien jeder Fassung: raw/fassungen/<quelle>/<prüfsumme12><endung> */
export const FASSUNGEN = `${RAW}/fassungen`;
export const QUELLENREGISTER = `${RAW}/quellenregister.json`;
/** Abgeleitete, jederzeit neu erzeugbare Dateien (nicht versioniert). */
export const AUSZUEGE = ".brain/auszuege";

/** Wurzel des Wikis: BRAIN_WURZEL oder das aktuelle Verzeichnis (./brain setzt es auf das Repo). */
export function brainWurzel(): string {
  return process.env.BRAIN_WURZEL ?? process.cwd();
}

/** Wurzel der Engine, zu der dieser Code gehört (dort liegt ./brain). */
export const ENGINE = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");

export function absolut(wurzel: string, relativ: string): string {
  return join(wurzel, ...relativ.split("/"));
}

/** Zentrale Filterregel für Verzeichnis-Walks: versteckte Dateien und Office-Sperrdateien (~$…) fallen weg. */
export function istAusgelassen(name: string): boolean {
  return name.startsWith(".") || name.startsWith("~$");
}

/**
 * Zentrale Naht für alle Verzeichnis-Walks (Spec #202, Kandidat 6): alle Dateien unter `ordner`
 * (relativ zu `wurzel`, "" = die Wurzel selbst), rekursiv als relative Pfade mit "/" getrennt
 * (inklusive `ordner`-Präfix), sortiert. Ein Eintrag fällt weg, wenn `ausgenommen(name, pfad)`
 * zutrifft — vorbelegt mit der zentralen Regel istAusgelassen (versteckt und ~$…). Alles, was kein
 * Ordner ist, zählt als Datei (Softlinks eingeschlossen, wie der Puffer-Hash in wiki/auswertung.ts
 * sie über readlinkSyncbeiträgt).
 */
export function listeDateien(
  wurzel: string,
  ordner: string,
  ausgenommen: (name: string, pfad: string) => boolean = istAusgelassen,
): string[] {
  const gefunden: string[] = [];
  const besuche = (rel: string) => {
    for (const eintrag of readdirSync(absolut(wurzel, rel), { withFileTypes: true })) {
      const pfad = rel ? `${rel}/${eintrag.name}` : eintrag.name;
      if (ausgenommen(eintrag.name, pfad)) continue;
      if (eintrag.isDirectory()) besuche(pfad);
      else gefunden.push(pfad);
    }
  };
  besuche(ordner);
  return gefunden.sort((a, b) => a.localeCompare(b));
}
