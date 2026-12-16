// Liest die Markdown-Dateien in content/ mit Frontmatter und Syntaxbaum (wie Quartz: unified/remark).
import { readFileSync, readdirSync } from "node:fs";
import type { Root } from "mdast";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { parse } from "yaml";
import { CONTENT, absolut } from "../wurzel.ts";
import { wertText } from "./wert.ts";

/** Von OKF reservierte Dateinamen; sie sind keine Inhaltsseiten (Concepts). */
export const RESERVIERT = new Set(["index.md", "log.md"]);

export type Seite = {
  /** Pfad relativ zur Wurzel, z. B. content/quellen/workshop.md */
  datei: string;
  /** Ordner relativ zu content/, "" für die Wurzel */
  ordner: string;
  /** Dateiname, z. B. workshop.md */
  name: string;
  /** Frontmatter; null, wenn es fehlt */
  frontmatter: Record<string, unknown> | null;
  /** Fehlermeldung, falls das Frontmatter kein gültiges YAML-Objekt ist */
  frontmatterFehler?: string;
  text: string;
  baum: Root;
};

export function istInhaltsseite(seite: Seite): boolean {
  return !RESERVIERT.has(seite.name);
}

/** Seitentypen (Frontmatter `type`), auf die die Werkzeuge reagieren (Schema, „Seitentypen und Bereiche“). */
export const SEITENTYP = {
  ziel: "ziel",
  quelle: "quelle",
  antwort: "antwort",
  pruefkorb: "pruefkorb",
  retro: "retro",
} as const;

/** Frontmatter `type` der Seite, "" ohne Angabe. */
export function seitentyp(seite: Seite): string {
  return wertText(seite.frontmatter?.type);
}

/** Inhaltsseiten eines Typs. */
export function seitenVomTyp(seiten: Seite[], typ: (typeof SEITENTYP)[keyof typeof SEITENTYP]): Seite[] {
  return seiten.filter((s) => istInhaltsseite(s) && seitentyp(s) === typ);
}

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkFrontmatter, ["yaml"]);

export function ladeSeite(wurzel: string, datei: string): Seite {
  const text = readFileSync(absolut(wurzel, datei), "utf8");
  const baum = parser.parse(text);
  const teile = datei.slice(CONTENT.length + 1).split("/");
  const name = teile.pop()!;
  const seite: Seite = { datei, ordner: teile.join("/"), name, frontmatter: null, text, baum };
  const kopf = baum.children[0];
  if (kopf?.type === "yaml") {
    try {
      const wert = parse(kopf.value);
      if (wert && typeof wert === "object" && !Array.isArray(wert)) seite.frontmatter = wert;
      else seite.frontmatterFehler = "Frontmatter ist kein YAML-Objekt";
    } catch (fehler) {
      seite.frontmatterFehler = `Frontmatter ist kein gültiges YAML: ${(fehler as Error).message.split("\n")[0]}`;
    }
  }
  return seite;
}

/** Alle .md-Dateien unter content/ (ohne versteckte Ordner), sortiert. */
export function ladeSeiten(wurzel: string): Seite[] {
  return markdownDateien(wurzel).map((datei) => ladeSeite(wurzel, datei));
}

export function markdownDateien(wurzel: string): string[] {
  const gefunden: string[] = [];
  const besuche = (ordner: string) => {
    for (const eintrag of readdirSync(absolut(wurzel, ordner), { withFileTypes: true })) {
      if (eintrag.name.startsWith(".")) continue;
      const pfad = `${ordner}/${eintrag.name}`;
      if (eintrag.isDirectory()) besuche(pfad);
      else if (eintrag.isFile() && eintrag.name.endsWith(".md")) gefunden.push(pfad);
    }
  };
  besuche(CONTENT);
  return gefunden.sort((a, b) => a.localeCompare(b));
}

/** Alle Ordner unter content/ (relativ zu content/, "" = Wurzel), ohne versteckte. */
export function ordnerInContent(wurzel: string): string[] {
  const gefunden: string[] = [""];
  const besuche = (ordner: string) => {
    for (const eintrag of readdirSync(absolut(wurzel, `${CONTENT}${ordner ? "/" + ordner : ""}`), {
      withFileTypes: true,
    })) {
      if (eintrag.name.startsWith(".") || !eintrag.isDirectory()) continue;
      const pfad = ordner ? `${ordner}/${eintrag.name}` : eintrag.name;
      gefunden.push(pfad);
      besuche(pfad);
    }
  };
  besuche("");
  return gefunden.sort((a, b) => a.localeCompare(b));
}
