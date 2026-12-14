// Feste Ablageorte im Repo. Alle Pfade in Ausgaben und im Quellenregister sind
// relativ zur Wurzel und mit "/" getrennt.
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
