// Protokoll: ein Eintrag je Ingest als eigene Datei protokoll/<JJJJ-MM-TT>T<hhmmss>Z-<kürzel>.md.
// `aufbereiten` führt alle Einträge zu content/log.md zusammen (neueste zuerst, je Tag eine
// Überschrift); die Regel `log-aktuell` vergleicht mit derselben Berechnung. Eine neue Datei je
// Ingest kollidiert beim Merge nie. Ein altes, von Hand gepflegtes log.md übernimmt `aufbereiten`
// einmalig als Einträge (deterministische Namen, damit parallele Übernahmen gleich ausfallen).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { CONTENT, absolut } from "../wurzel.ts";

export const PROTOKOLL = "protokoll";
export const LOG = `${CONTENT}/log.md`;
/** Tag für übernommene Einträge ohne Tagesüberschrift; sortiert hinter alle echten Tage. */
const UNDATIERT = "0000-00-00";

const HINWEIS =
  "<!-- Erzeugt von ./brain aufbereiten aus den Einträgen in protokoll/. Nie von Hand bearbeiten; neue Einträge mit ./brain protokoll. -->";
const EINTRAG = /^(\d{4}-\d\d-\d\d)T(\d{6})Z-[\w-]+\.md$/;

export type Eintrag = { datei: string; tag: string; text: string };

/** Alle Einträge, neueste zuerst (nach Dateiname, der mit Datum und Uhrzeit beginnt). */
export function eintraege(wurzel: string): Eintrag[] {
  const ordner = absolut(wurzel, PROTOKOLL);
  if (!existsSync(ordner)) return [];
  return readdirSync(ordner)
    .filter((name) => EINTRAG.test(name))
    .sort()
    .reverse()
    .map((name) => ({
      datei: `${PROTOKOLL}/${name}`,
      tag: EINTRAG.exec(name)![1],
      text: readFileSync(absolut(wurzel, `${PROTOKOLL}/${name}`), "utf8").trim(),
    }))
    .filter((e) => e.text !== "");
}

/** Legt einen neuen Eintrag an und gibt seinen Pfad zurück. */
export function neuerEintrag(wurzel: string, text: string, jetzt = new Date()): string {
  const zeit = jetzt
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z"); // 20260302T101500Z
  const stempel = `${zeit.slice(0, 4)}-${zeit.slice(4, 6)}-${zeit.slice(6, 8)}T${zeit.slice(9, 15)}Z`;
  mkdirSync(absolut(wurzel, PROTOKOLL), { recursive: true });
  const datei = `${PROTOKOLL}/${stempel}-${randomBytes(2).toString("hex")}.md`;
  writeFileSync(absolut(wurzel, datei), `${text.trim()}\n`, { flag: "wx" });
  return datei;
}

/** Erwartetes content/log.md aus den Einträgen; null, wenn es weder Einträge noch ein log.md gibt. */
export function erwartetesLog(wurzel: string): string | null {
  const alle = eintraege(wurzel);
  if (alle.length === 0 && !existsSync(absolut(wurzel, LOG))) return null;
  const teile = ["---\ntitle: Log\ndescription: Chronologisches Protokoll der Ingests, neueste zuerst\n---", HINWEIS];
  let tag = "";
  let block: string[] = [];
  const schliesse = () => {
    if (block.length > 0) teile.push(`## ${tag === UNDATIERT ? "Ohne Datum" : tag}\n\n${block.join("\n")}`);
    block = [];
  };
  for (const e of alle) {
    if (e.tag !== tag) {
      schliesse();
      tag = e.tag;
    }
    block.push(`- ${e.text.split("\n").join("\n  ")}`);
  }
  schliesse();
  return `${teile.join("\n\n")}\n`;
}

/** Ein log.md ohne den Hinweis stammt aus der Zeit vor dem Protokoll und wird übernommen. */
export function istAltesLog(wurzel: string): boolean {
  const datei = absolut(wurzel, LOG);
  return existsSync(datei) && !readFileSync(datei, "utf8").includes(HINWEIS);
}

/**
 * Übernimmt ein altes log.md als Einträge: je Listenelement unter einer Tagesüberschrift eine Datei.
 * Die Namen sind aus Tag und Position abgeleitet (Uhrzeit 000000, Kürzel `alt-<nr>`, die erste Zeile
 * des Logs hat die höchste Nummer); vorhandene Dateien bleiben unberührt. Gibt die neuen Pfade zurück.
 */
export function uebernehmeAltesLog(wurzel: string): string[] {
  if (!istAltesLog(wurzel)) return [];
  const eintragsliste = altesLogEintraege(readFileSync(absolut(wurzel, LOG), "utf8"));
  const neu: string[] = [];
  const nr = new Map<string, number>();
  for (const e of eintragsliste) nr.set(e.tag, (nr.get(e.tag) ?? 0) + 1);
  mkdirSync(absolut(wurzel, PROTOKOLL), { recursive: true });
  for (const e of eintragsliste) {
    const n = nr.get(e.tag)!;
    nr.set(e.tag, n - 1);
    const datei = `${PROTOKOLL}/${e.tag}T000000Z-alt-${String(n).padStart(3, "0")}.md`;
    if (existsSync(absolut(wurzel, datei))) continue;
    writeFileSync(absolut(wurzel, datei), `${e.zeilen.join("\n")}\n`);
    neu.push(datei);
  }
  return neu;
}

/** Listenelemente eines alten log.md mit ihrem Tag; Fortsetzungszeilen gehören zum davor stehenden Element. */
function altesLogEintraege(text: string): { tag: string; zeilen: string[] }[] {
  const eintragsliste: { tag: string; zeilen: string[] }[] = [];
  let tag = UNDATIERT;
  for (const zeile of text.split("\n")) {
    const kopf = /^## (?:(\d{4}-\d\d-\d\d)|Ohne Datum)\s*$/.exec(zeile);
    if (kopf) {
      tag = kopf[1] ?? UNDATIERT;
      continue;
    }
    if (istRauschen(zeile)) continue;
    const punkt = /^[-*] (.*)$/.exec(zeile);
    const letzter = eintragsliste.at(-1);
    if (punkt) {
      eintragsliste.push({ tag, zeilen: [punkt[1]] });
    } else if (letzter && letzter.tag === tag) {
      letzter.zeilen.push(zeile.replace(/^ {1,2}/, ""));
    }
  }
  return eintragsliste;
}

/** Überschriften, Leerzeilen und der Kopf (Frontmatter) eines alten log.md zählen nicht als Eintrag. */
function istRauschen(zeile: string): boolean {
  return /^#{1,6} /.test(zeile) || zeile.trim() === "" || zeile === "---" || /^(title|description):/.test(zeile);
}
