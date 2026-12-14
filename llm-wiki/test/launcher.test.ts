// Launcher und einrichten (#369, ADR 0007): Ein Brain außerhalb des Engine-Repos findet seine Engine über die
// ignorierte Datei .brain/engine.yaml. Der Launcher kann nur einrichten und die Engine starten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fixtureBrain } from "./fixture-brain.ts";
import { type Aufruf, BRAIN_CLI, frischeRegistry } from "./hilfen.ts";

const ENGINE = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");
const LAUNCHER = fileURLToPath(new URL("../launcher/brain", import.meta.url));

/** Ein Brain aus dem leeren Fixture, mit Launcher im Wurzelordner (wie ihn ein Brain-Repo trägt). */
function brainMitLauncher(fixture = "brain-format-2-leer"): string {
  const wurzel = fixtureBrain(fixture);
  copyFileSync(LAUNCHER, join(wurzel, "brain"));
  chmodSync(join(wurzel, "brain"), 0o755);
  return wurzel;
}

function launcher(wurzel: string, args: string[], env: Record<string, string> = {}): Aufruf {
  const umgebung: Record<string, string | undefined> = { ...process.env, BRAIN_REGISTRY: frischeRegistry(), ...env };
  delete umgebung.BRAIN_WURZEL;
  const r = spawnSync(join(wurzel, "brain"), args, { cwd: wurzel, encoding: "utf8", env: umgebung });
  return { code: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

const git = (cwd: string, ...args: string[]) =>
  spawnSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.org", ...args], { cwd, encoding: "utf8" });

test("ohne Einrichtung → Meldung „bitte einrichten“, Exit-Code ungleich 0", () => {
  const brain = brainMitLauncher();

  const r = launcher(brain, ["pruefen"]);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /einrichten/);
  assert.equal(existsSync(join(brain, ".brain", "engine.yaml")), false);
});

test("einrichten --engine <pfad> → pruefen läuft im Brain gegen diese Engine", () => {
  const brain = brainMitLauncher();

  const einrichten = launcher(brain, ["einrichten", "--engine", ENGINE]);
  assert.equal(einrichten.code, 0, einrichten.stderr);
  assert.equal(launcher(brain, ["aufbereiten"]).code, 0);
  const pruefen = launcher(brain, ["pruefen"]);

  assert.equal(pruefen.code, 0, pruefen.stderr + pruefen.stdout);
  assert.deepEqual(JSON.parse(pruefen.stdout), []);
  const yaml = readFileSync(join(brain, ".brain", "engine.yaml"), "utf8");
  assert.match(yaml, /^typ: pfad$/m);
  assert.ok(yaml.split("\n").includes(`pfad: ${ENGINE}`), yaml);
});

test("einrichten erzeugt die Skill-Stubs im Brain", () => {
  const brain = brainMitLauncher();

  launcher(brain, ["einrichten", "--engine", ENGINE]);

  assert.ok(existsSync(join(brain, ".claude", "skills", "brain-query", "SKILL.md")));
});

test("die Engine-Datei wird nicht versioniert (steht in .gitignore des Brains)", () => {
  const brain = brainMitLauncher();
  git(brain, "init", "-q");

  launcher(brain, ["einrichten", "--engine", ENGINE]);
  git(brain, "add", "-A");

  const tracked = git(brain, "ls-files").stdout.split("\n");
  assert.ok(!tracked.includes(".brain/engine.yaml"), tracked.join(", "));
  assert.equal(git(brain, "check-ignore", ".brain/engine.yaml").status, 0);
});

test("einrichten wiederholt aufgerufen → .gitignore bekommt den Eintrag nur einmal", () => {
  const brain = brainMitLauncher();

  launcher(brain, ["einrichten", "--engine", ENGINE]);
  launcher(brain, ["einrichten", "--engine", ENGINE]);

  const zeilen = readFileSync(join(brain, ".gitignore"), "utf8").split("\n");
  assert.equal(zeilen.filter((z) => z === ".brain/").length, 1);
});

test("einrichten --engine mit Pfad ohne Engine → Fehler, nichts eingerichtet", () => {
  const brain = brainMitLauncher();
  const leer = mkdtempSync(join(tmpdir(), "wiki-keine-engine-"));

  const r = launcher(brain, ["einrichten", "--engine", leer]);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Engine/);
  assert.equal(existsSync(join(brain, ".brain", "engine.yaml")), false);
});

test("einrichten ohne --engine und ohne Engine-Quelle in der Konfiguration → Fehler mit Hinweis", () => {
  const brain = brainMitLauncher();

  const r = launcher(brain, ["einrichten"]);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /--engine/);
});

test("einrichten ohne --engine → holt die in der Konfiguration genannte Engine-Quelle in den Cache", () => {
  const quelle = mkdtempSync(join(tmpdir(), "wiki-engine-quelle-"));
  // Eine Attrappe: Die Engine selbst schreibt die Engine-Datei, der Launcher startet nur.
  writeFileSync(
    join(quelle, "brain"),
    [
      "#!/usr/bin/env bash",
      'echo "engine-gestartet $1 in $BRAIN_WURZEL"',
      'mkdir -p "$BRAIN_WURZEL/.brain"',
      `printf 'typ: pfad\\npfad: %s\\n' "$(cd "$(dirname "$0")" && pwd)" > "$BRAIN_WURZEL/.brain/engine.yaml"`,
      "",
    ].join("\n"),
  );
  chmodSync(join(quelle, "brain"), 0o755);
  git(quelle, "init", "-q");
  git(quelle, "add", "-A");
  git(quelle, "commit", "-q", "-m", "Engine");
  const brain = brainMitLauncher();
  writeFileSync(join(brain, "brain-konfig.json"), JSON.stringify({ format: 2, "engine-quelle": quelle }));
  const cache = mkdtempSync(join(tmpdir(), "wiki-engine-cache-"));

  const r = launcher(brain, ["einrichten"], { BRAIN_ENGINE_CACHE: cache });

  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.includes(`engine-gestartet einrichten in ${brain}`), r.stdout);
  assert.ok(existsSync(join(cache, "engine", "brain")), "Engine liegt im Cache");
  assert.match(readFileSync(join(brain, ".brain", "engine.yaml"), "utf8"), /^pfad: .*\/engine$/m);
});

test("Engine-Befehl einrichten in einem Ordner ohne Brain → Ablehnung", () => {
  const leer = mkdtempSync(join(tmpdir(), "wiki-kein-brain-"));
  const r = spawnSync(BRAIN_CLI, ["einrichten"], {
    cwd: leer,
    encoding: "utf8",
    env: { ...process.env, BRAIN_WURZEL: leer },
  });

  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Brain/);
});
