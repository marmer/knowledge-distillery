// ./brain aufbereiten: schreibt alle abgeleiteten Seiten (pruefkorb.md, index.md je Ordner).
// Gibt die geänderten Dateien als JSON-Liste aus.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { erwarteteErsetztHinweise } from "../wiki/abloesung.ts";
import { erwarteteIndizes, veralteteTeilIndizes } from "../wiki/indizes.ts";
import { PRUEFKORB, erwarteterPruefkorb } from "../wiki/pruefkorb.ts";
import { CHANGELOG, erwarteterChangelog } from "../wiki/changelog.ts";
import { LOG, erwartetesLog, uebernehmeAltesLog } from "../wiki/protokoll.ts";
import { ladeSeiten } from "../wiki/seiten.ts";
import { erwarteteStufenfelder } from "../wiki/vertrauen.ts";
import { absolut } from "../wurzel.ts";

export function aufbereiten(wurzel: string, argumente: string[]): number {
  if (argumente.length > 0) throw new Abbruch(`Unbekannte Argumente: ${argumente.join(" ")}`);
  const geaendert: string[] = [];
  const schreibe = (datei: string, inhalt: string) => {
    const ziel = absolut(wurzel, datei);
    if (existsSync(ziel) && readFileSync(ziel, "utf8") === inhalt) return;
    writeFileSync(ziel, inhalt);
    geaendert.push(datei);
  };
  // Erst das Protokoll: ein altes log.md wird in Einträge übernommen, dann entsteht log.md aus allen Einträgen.
  uebernehmeAltesLog(wurzel);
  const log = erwartetesLog(wurzel);
  if (log !== null) schreibe(LOG, log);
  // Changelog der Beispiel-Instanz: nur mit Eingabedaten (changelog-daten.json).
  const changelog = erwarteterChangelog(wurzel);
  if (changelog !== null) schreibe(CHANGELOG, changelog);
  // Erst der Prüfkorb: er ist selbst eine Seite und erscheint im Root-Index.
  schreibe(PRUEFKORB, erwarteterPruefkorb(wurzel));
  // Vertrauensstufe als abgeleitetes Feld in jeder Inhaltsseite (Regel nur in vertrauen.ts).
  // Der Ersetzt-Hinweis (Regel nur in abloesung.ts) baut auf dem Text mit Stufenfeld auf: eine Schreibung je Seite.
  const seiten = ladeSeiten(wurzel);
  const stufen = erwarteteStufenfelder(seiten);
  for (const [datei, inhalt] of new Map([...stufen, ...erwarteteErsetztHinweise(wurzel, seiten, stufen)]))
    schreibe(datei, inhalt);
  // Unter-Indizes, die nicht mehr nötig sind (Bereich geschrumpft), samt Ordner entfernen, aber nur wenn der Ordner allein index.md enthält.
  for (const datei of veralteteTeilIndizes(wurzel)) {
    const ordner = dirname(absolut(wurzel, datei));
    const inhalt = readdirSync(ordner);
    if (inhalt.length !== 1 || inhalt[0] !== "index.md") {
      console.error(`Veralteter Unter-Index nicht gelöscht, da der Ordner weitere Dateien enthält: ${dirname(datei)}`);
      continue;
    }
    rmSync(ordner, { recursive: true });
    geaendert.push(datei);
  }
  for (const [datei, inhalt] of erwarteteIndizes(wurzel)) {
    mkdirSync(dirname(absolut(wurzel, datei)), { recursive: true });
    schreibe(datei, inhalt);
  }
  console.log(JSON.stringify(geaendert, null, 2));
  return 0;
}
