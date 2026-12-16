// Verweise (Standard-Markdown-Links) zwischen Wiki-Seiten auflösen, wie die Oberfläche es tut:
// "/…" relativ zu content/, sonst relativ zur Seite; ohne Endung wird ".md" bzw. "<ordner>/index.md" versucht.
import { existsSync, statSync } from "node:fs";
import { posix } from "node:path";
import { visit } from "unist-util-visit";
import { CONTENT, absolut } from "../wurzel.ts";
import type { Seite } from "./seiten.ts";

const MIT_SCHEMA = /^[a-z][a-z0-9+.-]*:/i;

export type Verweis =
  | { art: "extern" }
  | { art: "verlaesst"; url: string }
  | { art: "leer"; url: string }
  | { art: "seite"; url: string; datei: string };

/** Alle Verweise einer Seite mit ihrem Ziel (Datei relativ zur Wurzel, z. B. content/x/y.md). */
export function verweiseDerSeite(wurzel: string, seite: Seite): Verweis[] {
  const verweise: Verweis[] = [];
  visit(seite.baum, ["link", "definition"], (knoten) => {
    const url = (knoten as { url: string }).url;
    if (!url || url.startsWith("#") || url.startsWith("//") || MIT_SCHEMA.test(url)) {
      verweise.push({ art: "extern" });
      return;
    }
    const ziel = aufloesen(url, seite.ordner);
    if (ziel === null) {
      verweise.push({ art: "verlaesst", url });
      return;
    }
    const datei = vorhandeneDatei(wurzel, ziel);
    verweise.push(datei === null ? { art: "leer", url } : { art: "seite", url, datei });
  });
  return verweise;
}

/**
 * Fragment und Abfrage abschneiden (wie /[#?].*$/): ab dem ersten # oder ?, das hinter dem letzten Zeilenende-Zeichen
 * steht. Ohne Regex, damit die Suche bei vielen # nicht quadratisch wird.
 */
function ohneFragmentUndAbfrage(url: string): string {
  const letzterUmbruch = Math.max(...["\n", "\r", "\u2028", "\u2029"].map((z) => url.lastIndexOf(z)));
  for (let i = letzterUmbruch + 1; i < url.length; i++) {
    if (url[i] === "#" || url[i] === "?") return url.slice(0, i);
  }
  return url;
}

/** Ziel relativ zu content/ oder null, wenn es content/ verlässt. */
function aufloesen(url: string, ordner: string): string | null {
  let pfad = ohneFragmentUndAbfrage(url);
  try {
    pfad = decodeURI(pfad);
  } catch {
    // unverändert lassen
  }
  const ziel = pfad.startsWith("/") ? posix.normalize(pfad.slice(1)) : posix.join(ordner, pfad);
  if (ziel === ".." || ziel.startsWith("../")) return null;
  return ziel === "." ? "" : ziel.replace(/\/$/, "");
}

function vorhandeneDatei(wurzel: string, ziel: string): string | null {
  const basis = ziel === "" ? CONTENT : `${CONTENT}/${ziel}`;
  for (const k of [basis, `${basis}.md`, `${basis}/index.md`]) {
    const datei = absolut(wurzel, k);
    if (existsSync(datei) && statSync(datei).isFile()) return k;
  }
  return null;
}

/** Datei (relativ zur Wurzel) hinter einem Verweis, aufgelöst wie in der Oberfläche; null, wenn es sie nicht gibt. */
export function zielDatei(wurzel: string, url: string, ordner = ""): string | null {
  const ziel = aufloesen(url, ordner);
  return ziel === null ? null : vorhandeneDatei(wurzel, ziel);
}
