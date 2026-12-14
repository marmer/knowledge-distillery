// Pre-Commit-Hook (.githooks/pre-commit) und seine Selbstaktivierung durch ./brain (Spec #290, Nachtrag 5).
// Alles in temporären Git-Repos, nie im echten Klon: Der Ursprung enthält das echte ./brain und den echten
// Hook, der Klon bekommt den Unterbau (llm-wiki/) nur als Verweis, damit der Hook im Container ./brain stil ausführt.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { BRAIN_CLI, lies, schreibe } from "./hilfen.ts";

const WURZEL = dirname(BRAIN_CLI);
const SCHLECHT_TS = "const   a = {x:1,\n y:2};\nexport {a};\n";
const GUT_TS = "const a = { x: 1, y: 2 };\nexport { a };\n";
const UNFORMATIERT_JSON = '{"a":1,\n"b":2}\n';

/** Umgebung für Git: nur die Konfiguration des temporären Repos, nie die des Entwicklers. */
const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.org",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.org",
};
/** Wie auf dem Rechner (nicht im Container), aber ohne erreichbares Docker. */
const OHNE_DOCKER = { ...GIT_ENV, BRAIN_IM_CONTAINER: "", BRAIN_DOCKER: "/gibt/es/nicht/docker" };
/** Im Container: ./brain führt den Befehl direkt aus (so läuft der Hook in diesen Tests). */
const IM_CONTAINER = { ...GIT_ENV, BRAIN_IM_CONTAINER: "1" };

type Ergebnis = { code: number; ausgabe: string };

function git(ordner: string, env: NodeJS.ProcessEnv, ...argumente: string[]): Ergebnis {
  const r = spawnSync("git", ["-C", ordner, ...argumente], { env, encoding: "utf8" });
  return { code: r.status ?? -1, ausgabe: r.stdout + r.stderr };
}

function wikiIn(ordner: string, env: NodeJS.ProcessEnv, ...argumente: string[]): Ergebnis {
  const r = spawnSync(join(ordner, "brain"), argumente, { cwd: ordner, env, encoding: "utf8" });
  return { code: r.status ?? -1, ausgabe: r.stdout + r.stderr };
}

/** Frisch geklontes temporäres Repo, dessen Ursprung ./brain und den Hook versioniert (noch nicht aktiviert). */
function frischerKlon(): string {
  const ursprung = mkdtempSync(join(tmpdir(), "brain-hook-ursprung-"));
  mkdirSync(join(ursprung, ".githooks"));
  copyFileSync(BRAIN_CLI, join(ursprung, "brain"));
  copyFileSync(join(WURZEL, ".githooks", "pre-commit"), join(ursprung, ".githooks", "pre-commit"));
  // Synthetisches Brain: Die Wurzel des Engine-Repos trägt keine Konfiguration mehr (ADR 0007).
  writeFileSync(join(ursprung, "brain-konfig.json"), '{\n  "format": 2\n}\n');
  chmodSync(join(ursprung, "brain"), 0o755);
  chmodSync(join(ursprung, ".githooks", "pre-commit"), 0o755);
  assert.equal(git(ursprung, GIT_ENV, "init", "-q", "-b", "main").code, 0);
  assert.equal(git(ursprung, GIT_ENV, "add", "-A").code, 0);
  assert.equal(git(ursprung, GIT_ENV, "commit", "-q", "-m", "Start").code, 0);
  const klon = join(mkdtempSync(join(tmpdir(), "brain-hook-klon-")), "klon");
  const r = spawnSync("git", ["clone", "-q", ursprung, klon], { env: GIT_ENV, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  // Der Unterbau liegt nur als Verweis im Klon (ungetrackt), damit ./brain im Container wirklich läuft.
  symlinkSync(join(WURZEL, "llm-wiki"), join(klon, "llm-wiki"));
  return klon;
}

/** Klon, in dem der erste ./brain-Aufruf den Hook bereits aktiviert hat. */
function aktiverKlon(): string {
  const klon = frischerKlon();
  wikiIn(klon, OHNE_DOCKER, "fassungen");
  assert.equal(git(klon, GIT_ENV, "config", "core.hooksPath").ausgabe.trim(), ".githooks");
  return klon;
}

function commit(klon: string, env: NodeJS.ProcessEnv, dateien: Record<string, string>): Ergebnis {
  schreibe(klon, dateien);
  assert.equal(git(klon, env, "add", "--", ...Object.keys(dateien)).code, 0);
  return git(klon, env, "commit", "-q", "-m", "Änderung");
}

function anzahlCommits(klon: string): number {
  return Number(git(klon, GIT_ENV, "rev-list", "--count", "HEAD").ausgabe.trim());
}

test("Selbstaktivierung: erster ./brain-Aufruf im frischen Klon setzt core.hooksPath lokal und meldet es in einer Zeile", () => {
  const klon = frischerKlon();
  assert.equal(git(klon, GIT_ENV, "config", "--get", "core.hooksPath").code, 1);

  const erster = wikiIn(klon, OHNE_DOCKER, "fassungen");

  assert.equal(git(klon, GIT_ENV, "config", "--local", "--get", "core.hooksPath").ausgabe.trim(), ".githooks");
  const meldung = erster.ausgabe.split("\n").filter((z) => z.includes("core.hooksPath"));
  assert.equal(meldung.length, 1, erster.ausgabe);
  assert.match(meldung[0]!, /git config --unset core\.hooksPath/);
});

test("Selbstaktivierung: ein zweiter Aufruf schweigt", () => {
  const klon = frischerKlon();
  wikiIn(klon, OHNE_DOCKER, "fassungen");

  const zweiter = wikiIn(klon, OHNE_DOCKER, "fassungen");

  assert.doesNotMatch(zweiter.ausgabe, /hooksPath|Pre-Commit/);
});

test("Selbstaktivierung: ein bewusst anders gesetzter Wert bleibt unberührt und es gibt keine Meldung", () => {
  const klon = frischerKlon();
  git(klon, GIT_ENV, "config", "core.hooksPath", ".meine-hooks");

  const r = wikiIn(klon, OHNE_DOCKER, "fassungen");

  assert.equal(git(klon, GIT_ENV, "config", "core.hooksPath").ausgabe.trim(), ".meine-hooks");
  assert.doesNotMatch(r.ausgabe, /hooksPath|Pre-Commit/);
});

test("Selbstaktivierung: nach dem Rückbau (git config --unset core.hooksPath) setzt der nächste Aufruf ihn wieder", () => {
  const klon = aktiverKlon();
  assert.equal(git(klon, GIT_ENV, "config", "--unset", "core.hooksPath").code, 0);
  assert.equal(git(klon, GIT_ENV, "config", "--get", "core.hooksPath").code, 1);
  wikiIn(klon, OHNE_DOCKER, "fassungen");
  assert.equal(git(klon, GIT_ENV, "config", "core.hooksPath").ausgabe.trim(), ".githooks");
});

test("Hook: Commit mit Stilverstoß wird abgelehnt, mit Fundstelle; nichts wird committet", () => {
  const klon = aktiverKlon();
  const vorher = anzahlCommits(klon);

  const r = commit(klon, IM_CONTAINER, { "beispiel/schlecht.ts": SCHLECHT_TS });

  assert.notEqual(r.code, 0);
  assert.match(r.ausgabe, /beispiel\/schlecht\.ts:\d+/);
  assert.equal(anzahlCommits(klon), vorher);
  assert.equal(lies(klon, "beispiel/schlecht.ts"), SCHLECHT_TS, "der Hook verändert nichts");
});

test("Hook: sauberer Commit geht durch", () => {
  const klon = aktiverKlon();
  const vorher = anzahlCommits(klon);

  const r = commit(klon, IM_CONTAINER, { "beispiel/gut.ts": GUT_TS });

  assert.equal(r.code, 0, r.ausgabe);
  assert.equal(anzahlCommits(klon), vorher + 1);
});

test("Hook: Fachinhalte (content/, raw/) lösen ihn nicht aus", () => {
  const klon = aktiverKlon();
  const vorher = anzahlCommits(klon);

  const r = commit(klon, IM_CONTAINER, {
    "content/daten.json": UNFORMATIERT_JSON,
    "raw/quellenregister.json": UNFORMATIERT_JSON,
    "content/seite.md": "#  Seite  \n",
  });

  assert.equal(r.code, 0, r.ausgabe);
  assert.equal(anzahlCommits(klon), vorher + 1);
});

test("Hook: installierte Fremd-Skills lösen ihn nicht aus", () => {
  const klon = aktiverKlon();
  const vorher = anzahlCommits(klon);

  const r = commit(klon, IM_CONTAINER, {
    ".agents/skills/fremd/daten.json": UNFORMATIERT_JSON,
    ".claude/skills/fremd/daten.json": UNFORMATIERT_JSON,
  });

  assert.equal(r.code, 0, r.ausgabe);
  assert.equal(anzahlCommits(klon), vorher + 1);
});

test("Hook: Fachinhalte neben einer Stilverletzung ändern nichts, die Verletzung lehnt ab", () => {
  const klon = aktiverKlon();

  const r = commit(klon, IM_CONTAINER, {
    "content/daten.json": UNFORMATIERT_JSON,
    "beispiel/schlecht.ts": SCHLECHT_TS,
  });

  assert.notEqual(r.code, 0);
  assert.match(r.ausgabe, /beispiel\/schlecht\.ts:\d+/);
  assert.doesNotMatch(r.ausgabe, /content\/daten\.json/);
});

test("Hook: ohne Docker klare Meldung „nicht geprüft“ und Abbruch, kein stilles Bestehen", () => {
  const klon = aktiverKlon();
  const vorher = anzahlCommits(klon);

  const r = commit(klon, OHNE_DOCKER, { "beispiel/gut.ts": GUT_TS });

  assert.notEqual(r.code, 0);
  assert.match(r.ausgabe, /Docker/);
  assert.match(r.ausgabe, /nicht geprüft/);
  assert.equal(anzahlCommits(klon), vorher);
});

test("Hook: ohne Docker bricht ein Commit nur aus Fachinhalten nicht ab (es gibt nichts zu prüfen)", () => {
  const klon = aktiverKlon();

  const r = commit(klon, OHNE_DOCKER, { "content/seite.md": "# Seite\n" });

  assert.equal(r.code, 0, r.ausgabe);
});
