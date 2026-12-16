// ./brain stil [<pfad>…] [--korrigieren]: Lint und Formatierung (ADR 0005, Nachtrag Stil).
// TypeScript und JSON prüft Biome (Einstellungen: llm-wiki/biome.json), Python ruff (tests/ruff.toml).
// Ohne --korrigieren ändert der Befehl nichts. Fachinhalte (content/, raw/) und installierte Fremd-Skills werden
// nie angefasst.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, relative, resolve } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { CONTENT, RAW } from "../wurzel.ts";

/** Wurzel des Unterbaus (llm-wiki/): dort liegen biome.json und die Werkzeuge. */
const UNTERBAU = resolve(import.meta.dirname, "../..");
/** Wurzel des Repos, zu dem dieser Code gehört (dort liegt tests/ruff.toml). */
const QUELLE = resolve(UNTERBAU, "..");
const RUFF_KONFIG = join(QUELLE, "tests", "ruff.toml");

const BIOME_ENDUNGEN = new Set([".ts", ".mts", ".cts", ".js", ".mjs", ".cjs", ".json", ".jsonc"]);
const PYTHON_ENDUNGEN = new Set([".py"]);
/** Installierte Fremd-Skills: unveränderlich (skills-lock.json), nie Teil von ./brain stil. */
const FREMD = [".agents/skills", ".claude/skills"];
/** Ordner, die nie durchsucht werden: Fachinhalte, Abhängigkeiten, Zwischenstände. */
const AUSGELASSEN = new Set([".local", ".brain", ".git", "node_modules", "__pycache__", ".venv"]);

/** Kopfzeile eines Biome-Befunds: Pfad, optional Zeile und Spalte, Regel. Tags wie FIXABLE stehen vor dem Trennstrich. */
const BIOME_KOPF = /^(\S.*?)(?::(\d+):(\d+))? (\S+)(?: +[A-Z]+)* +━+$/;
/** Befunde, die gezählt werden: Format, Lint, Parsefehler und interne Fehler von Biome. */
const BIOME_REGELN = /^(format|lint\/|parse|internalError|organizeImports|assist\/)/;
/** Zeile der Biome-Diff-Ausgabe mit der Zeilennummer der alten Fassung (bei Format ohne Zeile im Kopf). */
// Zwei Fälle, ohne Überlappung von Leerraum-Mustern (sonst quadratisch bei langem Leerraum): mit Zeilennummer
// der alten Fassung vorn, oder nur Leerraum (ggf. mit einer Zahl dahinter) vor dem Zeichen.
const BIOME_DIFF = /^(?:\s*(\d+)\s+|\s+)(?:(\d+)\s*)?│ [-+]/;
/** Nachrichtenzeile eines Biome-Befunds: "  × …", "  ! …" oder "  i …". */
const BIOME_NACHRICHT = /^\s+[×!i] (.*)$/;

type Ziele = { biome: string[]; python: string[] };

export function stil(wurzel: string, argumente: string[]): number {
  const korrigieren = argumente.includes("--korrigieren");
  const pfade = argumente.filter((a) => a !== "--korrigieren");
  pruefeOptionen(pfade);
  const ziele = sammleZiele(pfade, wurzel);
  const befunde = pruefeBiome(ziele.biome, korrigieren, wurzel) + pruefeRuff(ziele.python, korrigieren, wurzel);
  return meldeErgebnis(befunde, korrigieren);
}

function pruefeOptionen(pfade: string[]): void {
  const unbekannt = pfade.find((p) => p.startsWith("-"));
  if (unbekannt) throw new Abbruch(`Unbekannte Option: ${unbekannt}\nAufruf: ./brain stil [<pfad>…] [--korrigieren]`);
}

/** Die Dateien, die geprüft werden: ohne Pfad der Unterbau und die Python-Tests, sonst die genannten Pfade. */
function sammleZiele(pfade: string[], wurzel: string): Ziele {
  const ziele: Ziele = { biome: [], python: [] };
  if (pfade.length === 0) {
    sammle(UNTERBAU, wurzel, ziele);
    sammle(join(QUELLE, "tests"), wurzel, ziele);
    return ziele;
  }
  for (const pfad of pfade) {
    const absolut = resolve(wurzel, pfad);
    if (!existsSync(absolut)) throw new Abbruch(`Pfad nicht gefunden: ${pfad}`);
    sammle(absolut, wurzel, ziele, true);
  }
  return ziele;
}

/** Sammelt die prüfbaren Dateien unter `pfad` (Datei oder Ordner); Fachinhalte der Wurzel werden ausgelassen. */
function sammle(pfad: string, wurzel: string, ziele: Ziele, ausdruecklich = false): void {
  const rel = relative(wurzel, pfad);
  if (rel === CONTENT || rel === RAW || rel.startsWith(`${CONTENT}/`) || rel.startsWith(`${RAW}/`)) {
    if (ausdruecklich) console.error(`Übersprungen (Fachinhalt, nie Teil von ./brain stil): ${rel}`);
    return;
  }
  if (FREMD.some((f) => rel === f || rel.startsWith(`${f}/`))) {
    if (ausdruecklich) console.error(`Übersprungen (installierter Fremd-Skill, nie Teil von ./brain stil): ${rel}`);
    return;
  }
  if (statSync(pfad).isDirectory()) {
    for (const eintrag of readdirSync(pfad).sort()) {
      if (AUSGELASSEN.has(eintrag)) continue;
      sammle(join(pfad, eintrag), wurzel, ziele);
    }
    return;
  }
  const endung = extname(pfad);
  if (BIOME_ENDUNGEN.has(endung)) ziele.biome.push(pfad);
  else if (PYTHON_ENDUNGEN.has(endung)) ziele.python.push(pfad);
  else if (ausdruecklich) console.error(`Übersprungen (kein TypeScript, JSON oder Python): ${rel}`);
}

/** Biome prüft die TypeScript- und JSON-Dateien; mit --korrigieren wird vorher formatiert. Liefert die Zahl der Befunde. */
function pruefeBiome(dateien: string[], korrigieren: boolean, wurzel: string): number {
  if (dateien.length === 0) return 0;
  if (korrigieren) biome(["--write"], dateien, wurzel);
  return biome([], dateien, wurzel);
}

/** ruff prüft die Python-Dateien; mit --korrigieren werden Lint und Format vorher behoben. Liefert die Zahl der Befunde. */
function pruefeRuff(dateien: string[], korrigieren: boolean, wurzel: string): number {
  if (dateien.length === 0) return 0;
  if (korrigieren) ruffKorrigieren(dateien, wurzel);
  return ruff(dateien, wurzel);
}

function meldeErgebnis(befunde: number, korrigieren: boolean): number {
  if (befunde === 0) return 0;
  console.error(
    `${befunde} Stilverstöße${korrigieren ? " (nicht automatisch behebbar)" : "; ./brain stil --korrigieren behebt, was möglich ist"}.`,
  );
  return 1;
}

type Lauf = { code: number; ausgabe: string };

/** Env für ruff: Farbcodes aus, die Befunde müssen maschinenlesbar bleiben (NO_COLOR schlägt CLICOLOR_FORCE). */
const OHNE_FARBEN = { ...process.env, NO_COLOR: "1", CLICOLOR: "0", CLICOLOR_FORCE: "0", FORCE_COLOR: "0" };

function lauf(befehl: string, argumente: string[], cwd: string, env: NodeJS.ProcessEnv = process.env): Lauf {
  const r = spawnSync(befehl, argumente, { cwd, env, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw new Abbruch(`${befehl} ließ sich nicht starten: ${r.error.message}`, 3);
  return { code: r.status ?? 3, ausgabe: `${r.stdout}${r.stderr}` };
}

/** Führt Biome (check) auf den Dateien aus; liefert die Zahl der Verstöße und gibt sie mit Fundstelle aus. */
function biome(optionen: string[], dateien: string[], wurzel: string): number {
  const bin = join(dirname(createRequire(import.meta.url).resolve("@biomejs/biome/package.json")), "bin", "biome");
  // cwd = Unterbau: Dort liegt biome.json; die Dateien dürfen überall liegen.
  const r = lauf(
    process.execPath,
    [bin, "check", ...optionen, "--colors=off", "--error-on-warnings", "--max-diagnostics=none", ...dateien],
    UNTERBAU,
  );
  if (optionen.length > 0) return 0;
  const befunde = biomeBefunde(r.ausgabe, wurzel);
  for (const b of befunde) console.log(b);
  if (r.code !== 0 && befunde.length === 0) {
    console.error(r.ausgabe);
    return 1;
  }
  return befunde.length;
}

/** Ein Befund der Biome-Ausgabe: Kopfzeile und die Zeilen bis zum nächsten Kopf. */
type BiomeBlock = { kopf: RegExpExecArray; rest: string[] };

/** Liest die Befunde aus der Standardausgabe von Biome und stellt sie als "Ort Regel: Nachricht" dar. */
function biomeBefunde(ausgabe: string, wurzel: string): string[] {
  return biomeBloecke(ausgabe)
    .filter((b) => BIOME_REGELN.test(b.kopf[4]!))
    .map((b) => biomeZeile(b, wurzel));
}

function biomeBloecke(ausgabe: string): BiomeBlock[] {
  const bloecke: BiomeBlock[] = [];
  for (const zeile of ausgabe.split("\n")) {
    const kopf = BIOME_KOPF.exec(zeile);
    if (kopf) bloecke.push({ kopf, rest: [] });
    else bloecke.at(-1)?.rest.push(zeile);
  }
  return bloecke;
}

function biomeZeile({ kopf: [, pfad, zeile, spalte, regel], rest }: BiomeBlock, wurzel: string): string {
  const rel = relative(wurzel, resolve(UNTERBAU, pfad!));
  const fundstelle = zeile ?? (regel === "format" ? ersteAenderungInDiff(rest) : undefined);
  const spaltenteil = spalte ? `:${spalte}` : "";
  const ort = fundstelle ? `${rel}:${fundstelle}${spaltenteil}` : rel;
  return `${ort} ${regel}: ${biomeNachricht(regel!, rest)}`.trimEnd();
}

/** Zeilennummer der ersten Änderung aus dem Diff eines Format-Befunds (Biome nennt sie nur dort). */
function ersteAenderungInDiff(rest: string[]): string | undefined {
  for (const zeile of rest) {
    const d = BIOME_DIFF.exec(zeile);
    const nummer = d?.[1] ?? d?.[2];
    if (nummer) return nummer;
  }
  return undefined;
}

function biomeNachricht(regel: string, rest: string[]): string {
  if (regel === "format") return "Datei ist nicht formatiert (./brain stil --korrigieren)";
  for (const zeile of rest) {
    const m = BIOME_NACHRICHT.exec(zeile);
    if (m?.[1]) return m[1];
  }
  return "";
}

function ruffKorrigieren(dateien: string[], wurzel: string): void {
  const rel = dateien.map((d) => relative(wurzel, d));
  lauf("ruff", ["check", "--config", RUFF_KONFIG, "--fix", "--quiet", ...rel], wurzel, OHNE_FARBEN);
  lauf("ruff", ["format", "--config", RUFF_KONFIG, "--quiet", ...rel], wurzel, OHNE_FARBEN);
}

/** Ergebnis eines ruff-Laufs: zusätzlich die Zahl der Befunde, die er ausgegeben hat. */
type RuffLauf = Lauf & { befunde: number };

/** Führt ruff (Lint und Format-Prüfung) aus; liefert die Zahl der Verstöße und gibt sie mit Fundstelle aus. */
function ruff(dateien: string[], wurzel: string): number {
  const rel = dateien.map((d) => relative(wurzel, d));
  const lint = ruffLint(rel, wurzel);
  // Scheitert ruff, ohne einen Befund zu nennen, ist das ein Fehler des Laufs: dann wird seine Ausgabe gemeldet und die Format-Prüfung entfällt.
  if (lint.code !== 0 && lint.befunde === 0) {
    console.error(lint.ausgabe);
    return 1;
  }
  const format = ruffFormat(rel, wurzel);
  if (format.code !== 0 && lint.befunde + format.befunde === 0) {
    console.error(format.ausgabe);
    return 1;
  }
  return lint.befunde + format.befunde;
}

function ruffLint(rel: string[], wurzel: string): RuffLauf {
  const r = lauf(
    "ruff",
    ["check", "--config", RUFF_KONFIG, "--output-format=concise", "--no-fix", ...rel],
    wurzel,
    OHNE_FARBEN,
  );
  const befunde = r.ausgabe.split("\n").filter((zeile) => /^\S+:\d+:\d+: /.test(zeile));
  for (const befund of befunde) console.log(befund);
  return { ...r, befunde: befunde.length };
}

function ruffFormat(rel: string[], wurzel: string): RuffLauf {
  const r = lauf("ruff", ["format", "--config", RUFF_KONFIG, "--diff", ...rel], wurzel, OHNE_FARBEN);
  const orte = ruffDiffOrte(r.ausgabe);
  for (const ort of orte) console.log(`${ort} format: Datei ist nicht formatiert (./brain stil --korrigieren)`);
  return { ...r, befunde: orte.length };
}

/** Je Datei im ruff-Diff der Ort "Datei:Zeile" der ersten Änderung (Zeile der alten Fassung). */
function ruffDiffOrte(ausgabe: string): string[] {
  const zeilen = ausgabe.split("\n");
  const orte: string[] = [];
  for (let i = 0; i < zeilen.length; i++) {
    const datei = dateikopf(zeilen, i);
    if (datei === undefined) continue;
    const zeile = ersteAenderung(zeilen, i + 2);
    if (zeile !== undefined) orte.push(`${datei}:${zeile}`);
  }
  return orte;
}

/** Pfad aus dem Kopf einer Datei im Diff: "--- a/<pfad>", gefolgt von "+++ b/<pfad>". */
function dateikopf(zeilen: string[], i: number): string | undefined {
  const kopf = /^--- (\S+)/.exec(zeilen[i]!);
  if (!kopf || !zeilen[i + 1]?.startsWith("+++ ")) return undefined;
  return kopf[1]!.replace(/^a\//, "");
}

/** Zeilennummer der alten Fassung bei der ersten geänderten Zeile einer Datei; der Kopf der nächsten Datei endet den Abschnitt. */
function ersteAenderung(zeilen: string[], start: number): number | undefined {
  let alt = 0;
  let imHunk = false;
  for (let i = start; i < zeilen.length && dateikopf(zeilen, i) === undefined; i++) {
    const zeile = zeilen[i]!;
    const hunk = /^@@ -(\d+)/.exec(zeile);
    if (hunk) {
      alt = Number(hunk[1]);
      imHunk = true;
    } else if (imHunk && !zeile.startsWith("+++ ")) {
      if (istAenderung(zeile)) return alt;
      if (zeile.startsWith(" ")) alt++;
      else imHunk = false;
    }
  }
  return undefined;
}

/** Zeile eines Hunks, die etwas ändert: entfernt ("-") oder eingefügt ("+"). */
function istAenderung(zeile: string): boolean {
  return zeile.startsWith("-") || zeile.startsWith("+");
}
