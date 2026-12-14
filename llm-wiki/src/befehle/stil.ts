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

type Ziele = { biome: string[]; python: string[] };

export function stil(wurzel: string, argumente: string[]): number {
  const korrigieren = argumente.includes("--korrigieren");
  const pfade = argumente.filter((a) => a !== "--korrigieren");
  const unbekannt = pfade.find((p) => p.startsWith("-"));
  if (unbekannt) throw new Abbruch(`Unbekannte Option: ${unbekannt}\nAufruf: ./brain stil [<pfad>…] [--korrigieren]`);

  const ziele: Ziele = { biome: [], python: [] };
  if (pfade.length === 0) {
    sammle(UNTERBAU, wurzel, ziele);
    sammle(join(QUELLE, "tests"), wurzel, ziele);
  } else {
    for (const pfad of pfade) {
      const absolut = resolve(wurzel, pfad);
      if (!existsSync(absolut)) throw new Abbruch(`Pfad nicht gefunden: ${pfad}`);
      sammle(absolut, wurzel, ziele, true);
    }
  }

  let befunde = 0;
  if (ziele.biome.length > 0) {
    if (korrigieren) biome(["--write"], ziele.biome, wurzel);
    befunde += biome([], ziele.biome, wurzel);
  }
  if (ziele.python.length > 0) {
    if (korrigieren) ruffKorrigieren(ziele.python, wurzel);
    befunde += ruff(ziele.python, wurzel);
  }
  if (befunde > 0) {
    console.error(
      `${befunde} Stilverstöße${korrigieren ? " (nicht automatisch behebbar)" : "; ./brain stil --korrigieren behebt, was möglich ist"}.`,
    );
    return 1;
  }
  return 0;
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

/** Liest die Befunde aus der Standardausgabe von Biome (Kopfzeile je Befund, bei Format der erste Diff-Zeile). */
function biomeBefunde(ausgabe: string, wurzel: string): string[] {
  const zeilen = ausgabe.split("\n");
  const befunde: string[] = [];
  const kopf = /^(\S.*?)(?::(\d+):(\d+))? (\S+)(?: +[A-Z]+)* ━+$/;
  for (let i = 0; i < zeilen.length; i++) {
    const treffer = kopf.exec(zeilen[i]!);
    if (!treffer || !/^(format|lint\/|parse|internalError|organizeImports|assist\/)/.test(treffer[4]!)) continue;
    const [, pfad, zeile, spalte, regel] = treffer;
    const rel = relative(wurzel, resolve(UNTERBAU, pfad!));
    let nachricht = "";
    let ersteZeile = zeile;
    for (let j = i + 1; j < zeilen.length && !kopf.test(zeilen[j]!); j++) {
      const text = zeilen[j]!;
      if (!nachricht) {
        const m = /^\s+[×!i] (.*)$/.exec(text);
        if (m) nachricht = m[1]!;
      }
      if (regel === "format" && !ersteZeile) {
        const d = /^\s*(\d+)?\s+(\d+)?\s*│ [-+]/.exec(text);
        if (d) ersteZeile = d[1] ?? d[2];
      }
    }
    if (regel === "format") nachricht = "Datei ist nicht formatiert (./brain stil --korrigieren)";
    const ort = ersteZeile ? `${rel}:${ersteZeile}${spalte ? `:${spalte}` : ""}` : rel;
    befunde.push(`${ort} ${regel}: ${nachricht}`.trimEnd());
  }
  return befunde;
}

function ruffKorrigieren(dateien: string[], wurzel: string): void {
  const rel = dateien.map((d) => relative(wurzel, d));
  lauf("ruff", ["check", "--config", RUFF_KONFIG, "--fix", "--quiet", ...rel], wurzel, OHNE_FARBEN);
  lauf("ruff", ["format", "--config", RUFF_KONFIG, "--quiet", ...rel], wurzel, OHNE_FARBEN);
}

/** Führt ruff (Lint und Format-Prüfung) aus; liefert die Zahl der Verstöße und gibt sie mit Fundstelle aus. */
function ruff(dateien: string[], wurzel: string): number {
  const rel = dateien.map((d) => relative(wurzel, d));
  let befunde = 0;
  const pruefung = lauf(
    "ruff",
    ["check", "--config", RUFF_KONFIG, "--output-format=concise", "--no-fix", ...rel],
    wurzel,
    OHNE_FARBEN,
  );
  for (const zeile of pruefung.ausgabe.split("\n")) {
    if (/^\S+:\d+:\d+: /.test(zeile)) {
      console.log(zeile);
      befunde++;
    }
  }
  if (pruefung.code !== 0 && befunde === 0) {
    console.error(pruefung.ausgabe);
    return 1;
  }
  const format = lauf("ruff", ["format", "--config", RUFF_KONFIG, "--diff", ...rel], wurzel, OHNE_FARBEN);
  let datei = "";
  let gemeldet = false;
  let alt = 0; // laufende Zeilennummer in der alten Fassung innerhalb eines Hunks
  let imHunk = false;
  const diff = format.ausgabe.split("\n");
  for (const [i, zeile] of diff.entries()) {
    const kopf = /^--- (\S+)/.exec(zeile);
    if (kopf && diff[i + 1]?.startsWith("+++ ")) {
      datei = kopf[1]!.replace(/^a\//, "");
      gemeldet = false;
      imHunk = false;
      continue;
    }
    const hunk = /^@@ -(\d+)/.exec(zeile);
    if (hunk) {
      alt = Number(hunk[1]);
      imHunk = true;
      continue;
    }
    if (!imHunk || zeile.startsWith("+++ ")) continue;
    if (zeile.startsWith("-") || zeile.startsWith("+")) {
      if (!gemeldet) {
        console.log(`${datei}:${alt} format: Datei ist nicht formatiert (./brain stil --korrigieren)`);
        gemeldet = true;
        befunde++;
      }
      if (zeile.startsWith("-")) alt++;
    } else if (zeile.startsWith(" ")) alt++;
    else imHunk = false;
  }
  if (format.code !== 0 && !gemeldet && befunde === 0) {
    console.error(format.ausgabe);
    return 1;
  }
  return befunde;
}
