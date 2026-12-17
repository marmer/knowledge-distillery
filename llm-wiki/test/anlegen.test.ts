// Wiki anlegen (#304): Unterbau ohne Fachinhalte an einen neuen Ort übertragen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  statSync,
  type Dirent,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAIN_CLI, brainCli, frischeRegistry, neuesRepo, schreibe } from "./hilfen.ts";

const SKILL_ANLEGEN = fileURLToPath(new URL("../skills/brain-anlegen/SKILL.md", import.meta.url));

function leererOrt(): string {
  return mkdtempSync(join(tmpdir(), "brain-ziel-"));
}

test("anlegen: nicht leerer Zielpfad → Abbruch mit Befund, nichts wird geschrieben", () => {
  const ziel = leererOrt();
  schreibe(ziel, { "notizen.txt": "schon da\n" });

  const r = brainCli(neuesRepo(), "anlegen", ziel);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /nicht leer/);
  assert.match(r.stderr, /notizen\.txt/);
  assert.deepEqual(readdirSync(ziel), ["notizen.txt"]);
});

test("Startskript: Zielpfad außerhalb des Repos wird angelegt, eingehängt und absolut übergeben", () => {
  const repo = neuesRepo({
    "llm-wiki/Dockerfile": "FROM scratch\n",
    "llm-wiki/package.json": "{}\n",
    "llm-wiki/package-lock.json": "{}\n",
    "docker-attrappe":
      '#!/bin/sh\ncase "$1" in\n  run) shift; printf \'%s\\n\' "$@" > "$(dirname "$0")/run.txt" ;;\nesac\nexit 0\n',
  });
  copyFileSync(BRAIN_CLI, join(repo, "brain"));
  chmodSync(join(repo, "docker-attrappe"), 0o755);
  const aufruf = leererOrt();
  const ziel = join(aufruf, "kunde b", "wiki #2");
  const env = {
    ...process.env,
    BRAIN_IM_CONTAINER: "",
    BRAIN_REGISTRY: frischeRegistry(),
    BRAIN_DOCKER: join(repo, "docker-attrappe"),
  };

  // Relativer Pfad, aufgerufen aus einem Ordner außerhalb des Repos.
  const r = spawnSync(join(repo, "brain"), ["anlegen", "kunde b/wiki #2"], { cwd: aufruf, env, encoding: "utf8" });

  assert.equal(r.status, 0, r.stderr);
  const run = readFileSync(join(repo, "run.txt"), "utf8").split("\n");
  assert.ok(run.includes(`${ziel}:${ziel}`), run.join("\n"));
  assert.equal(run.at(-2), ziel, "Ziel wird absolut an den Container übergeben");
  assert.ok(statSync(ziel).isDirectory(), "Ziel vorab angelegt (sonst legt Docker es als root an)");
});

test("Startskript: lehnt der Container das Ziel ab, bleibt kein vorab angelegter Ordner zurück", () => {
  const repo = neuesRepo({
    "llm-wiki/Dockerfile": "FROM scratch\n",
    "llm-wiki/package.json": "{}\n",
    "llm-wiki/package-lock.json": "{}\n",
    "docker-attrappe": '#!/bin/sh\ncase "$1" in\n  run) echo "abgelehnt" >&2; exit 2 ;;\nesac\nexit 0\n',
  });
  copyFileSync(BRAIN_CLI, join(repo, "brain"));
  chmodSync(join(repo, "docker-attrappe"), 0o755);
  const aufruf = leererOrt();
  const env = {
    ...process.env,
    BRAIN_IM_CONTAINER: "",
    BRAIN_REGISTRY: frischeRegistry(),
    BRAIN_DOCKER: join(repo, "docker-attrappe"),
  };

  const r = spawnSync(join(repo, "brain"), ["anlegen", "neu/tiefer"], { cwd: aufruf, env, encoding: "utf8" });

  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /abgelehnt/);
  assert.deepEqual(readdirSync(aufruf), [], "vorab angelegte Ordner wieder entfernt");
});

const ENGINE = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");

function angelegt(...zusatz: string[]): string {
  const ziel = join(leererOrt(), "neues brain (2)");
  const r = brainCli(neuesRepo(), "anlegen", ziel, ...zusatz);
  assert.equal(r.code, 0, r.stderr);
  return ziel;
}

/** Alle Dateien (auch Symlinks) unter `ordner`, relativ und mit "/" getrennt. */
function dateienUnter(ordner: string): string[] {
  return (readdirSync(ordner, { recursive: true, withFileTypes: true }) as Dirent[])
    .filter((e) => !e.isDirectory())
    .map((e) => relative(ordner, join(e.parentPath, e.name)));
}

test("anlegen: das Brain enthält kein Engine-Material, keine Egon- und Entwickler-Teile, keine arc42-Ordner", () => {
  const ziel = angelegt();

  for (const engine of [
    "llm-wiki",
    "brain-ui",
    "tests",
    "docs",
    ".githooks",
    "startBrainUI.sh",
    "GLOSSARY.md",
    "README.md",
    "CLAUDE.md",
    "egon",
    "content/arc42",
  ]) {
    assert.equal(existsSync(join(ziel, engine)), false, `${engine} darf nicht angelegt werden`);
  }
  assert.deepEqual(readdirSync(join(ziel, "content")), []);
  assert.deepEqual(readdirSync(join(ziel, "raw")), []);
});

test("anlegen: Launcher ist ausführbar, die Stubs verweisen auf ./brain skill, die Vorlage-AGENTS.md gilt für Fachinhalte", () => {
  const ziel = angelegt();

  assert.ok((statSync(join(ziel, "brain")).mode & 0o111) !== 0, "Launcher nicht ausführbar");
  const stub = readFileSync(join(ziel, ".agents/skills/brain-ingest/SKILL.md"), "utf8");
  assert.match(stub, /^---\nname: brain-ingest\ndescription: .+\n---/);
  assert.match(stub, /\.\/brain skill brain-ingest/);
  assert.ok(!lstatSync(join(ziel, ".agents/skills/brain-ingest")).isSymbolicLink(), "der Stub ist eine echte Datei");
  assert.equal(readlinkSync(join(ziel, ".claude/skills/brain-ingest")), "../../.agents/skills/brain-ingest");
  assert.equal(
    readFileSync(join(ziel, ".claude/skills/brain-ingest/SKILL.md"), "utf8"),
    stub,
    "Link löst auf den Stub auf",
  );
  const agents = readFileSync(join(ziel, "AGENTS.md"), "utf8");
  assert.match(agents, /Fachinhalte/);
  assert.match(agents, /eigener Branch/);
  assert.doesNotMatch(agents, /show-me|glab|GitLab|quellen-pfade|docs\/agents/);
  assert.deepEqual(
    dateienUnter(ziel).filter((d) => d.startsWith("llm-wiki/")),
    [],
  );
});

test("anlegen --engine-quelle <url> trägt die Engine-Quelle in die Konfiguration ein", () => {
  const ziel = angelegt("--engine-quelle", "https://example.org/engine.git");

  assert.deepEqual(JSON.parse(readFileSync(join(ziel, "brain-konfig.json"), "utf8")), {
    format: 2,
    "engine-quelle": "https://example.org/engine.git",
  });
});

test("anlegen: Ausgabe nennt Ziel und den Weg über einrichten und den Ziel-Skill", () => {
  const r = brainCli(neuesRepo(), "anlegen", join(leererOrt(), "neu"));

  const aus = JSON.parse(r.stdout) as { naechsterSchritt: string; einrichten: string };
  assert.equal(aus.naechsterSchritt, "brain-ziel");
  assert.match(aus.einrichten, /\.\/brain einrichten --engine/);
});

test("anlegen → einrichten über den Launcher → das neue Brain läuft ohne Befunde und ohne Stub-Meldung", () => {
  const ziel = angelegt();
  const umgebung: Record<string, string | undefined> = { ...process.env, BRAIN_REGISTRY: frischeRegistry() };
  delete umgebung.BRAIN_WURZEL;
  const lauf = (...args: string[]) =>
    spawnSync(join(ziel, "brain"), args, { cwd: ziel, encoding: "utf8", env: umgebung });

  const einrichten = lauf("einrichten", "--engine", ENGINE);
  assert.equal(einrichten.status, 0, einrichten.stderr);
  assert.equal(lauf("aufbereiten").status, 0);
  const pruefung = lauf("pruefen");

  assert.equal(pruefung.status, 0, pruefung.stderr + pruefung.stdout);
  assert.deepEqual(JSON.parse(pruefung.stdout), []);
});

// Git-Repo beim Anlegen (#384)

/** ./brain im Brain `ziel` (BRAIN_WURZEL) mit eigener Umgebung; ohne Identität des Aufrufers, soweit nicht gesetzt. */
function imBrain(ziel: string, args: string[], env: Record<string, string> = {}) {
  const umgebung: Record<string, string | undefined> = {
    ...process.env,
    BRAIN_REGISTRY: frischeRegistry(),
    BRAIN_WURZEL: ziel,
  };
  for (const k of ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL", "BRAIN_GIT"]) {
    delete umgebung[k];
  }
  Object.assign(umgebung, { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }, env);
  return spawnSync(BRAIN_CLI, args, { cwd: ziel, encoding: "utf8", env: umgebung });
}

function git(ort: string, ...args: string[]): string {
  const r = spawnSync("git", ["-C", ort, ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

function anlegenMitEnv(ziel: string, env: Record<string, string> = {}) {
  return imBrain(leererOrt(), ["anlegen", ziel], env);
}

test("anlegen: das Ziel ist ein Git-Repo auf main mit genau einem Startcommit und sauberem Arbeitsbaum", () => {
  const ziel = join(leererOrt(), "neu");

  const r = anlegenMitEnv(ziel);

  assert.equal(r.status, 0, r.stderr);
  assert.equal(git(ziel, "symbolic-ref", "--short", "HEAD"), "main");
  assert.equal(git(ziel, "rev-list", "--count", "HEAD"), "1");
  assert.equal(git(ziel, "status", "--porcelain"), "");
  const aus = JSON.parse(r.stdout) as { git: { vorhanden: boolean; init: boolean; commit: string }; dateien: string[] };
  assert.equal(aus.git.vorhanden, true);
  assert.equal(aus.git.init, true);
  assert.equal(aus.git.commit, git(ziel, "rev-parse", "--short", "HEAD"));
  assert.deepEqual(git(ziel, "ls-files").split("\n").sort(), aus.dateien, "der Startcommit enthält genau das Layout");
});

test("anlegen: der Startcommit läuft ohne Hooks und enthält .local und .brain nicht", () => {
  const ziel = join(leererOrt(), "neu");
  assert.equal(anlegenMitEnv(ziel).status, 0);

  assert.equal(git(ziel, "ls-files", ".local", ".brain"), "");
  assert.equal(
    spawnSync("git", ["-C", ziel, "config", "--get", "core.hooksPath"]).status,
    1,
    "Hook-Pfad nicht dauerhaft gesetzt",
  );
});

test("anlegen: der Commit trägt die Identität des Aufrufers, sonst die feste Rückfall-Identität", () => {
  const mit = join(leererOrt(), "mit");
  assert.equal(
    anlegenMitEnv(mit, {
      GIT_AUTHOR_NAME: "Karla Kuratorin",
      GIT_AUTHOR_EMAIL: "karla@beispiel.invalid",
      GIT_COMMITTER_NAME: "Karla Kuratorin",
      GIT_COMMITTER_EMAIL: "karla@beispiel.invalid",
    }).status,
    0,
  );
  assert.equal(
    git(mit, "log", "-1", "--format=%an <%ae>|%cn <%ce>"),
    "Karla Kuratorin <karla@beispiel.invalid>|Karla Kuratorin <karla@beispiel.invalid>",
  );

  const ohne = join(leererOrt(), "ohne");
  assert.equal(anlegenMitEnv(ohne).status, 0);
  assert.equal(git(ohne, "log", "-1", "--format=%an <%ae>"), "brain anlegen <brain@localhost>");
});

test("anlegen ohne Git auf dem Rechner (BRAIN_GIT=nein): Brain angelegt, git.vorhanden false, Exit 0, kein .git", () => {
  const ziel = join(leererOrt(), "neu");

  const r = anlegenMitEnv(ziel, { BRAIN_GIT: "nein" });

  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual((JSON.parse(r.stdout) as { git: unknown }).git, { vorhanden: false });
  assert.equal(existsSync(join(ziel, ".git")), false);
  assert.ok(existsSync(join(ziel, "brain-konfig.json")));
});

test("repo-einrichten holt den Repo-Schritt nach und ist idempotent", () => {
  const ziel = join(leererOrt(), "neu");
  assert.equal(anlegenMitEnv(ziel, { BRAIN_GIT: "nein" }).status, 0);

  const erst = imBrain(ziel, ["repo-einrichten"]);
  assert.equal(erst.status, 0, erst.stderr);
  const erstAus = JSON.parse(erst.stdout) as { git: { init: boolean; commit: string } };
  assert.equal(erstAus.git.init, true);
  assert.equal(git(ziel, "rev-list", "--count", "HEAD"), "1");
  assert.equal(git(ziel, "status", "--porcelain"), "");

  const zweit = imBrain(ziel, ["repo-einrichten"]);
  assert.equal(zweit.status, 0, zweit.stderr);
  const zweitAus = JSON.parse(zweit.stdout) as { git: { init: boolean; commit: string; nichtsZuTun: boolean } };
  assert.equal(zweitAus.git.nichtsZuTun, true);
  assert.equal(zweitAus.git.commit, erstAus.git.commit);
  assert.equal(git(ziel, "rev-list", "--count", "HEAD"), "1");
});

test("repo-einrichten ohne Brain (keine brain-konfig.json) → Abbruch", () => {
  const r = imBrain(leererOrt(), ["repo-einrichten"]);

  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /kein Brain/);
});

test("anlegen: ein Ziel mit nur einem leeren .git wird angenommen, der Startcommit kommt ins vorhandene Repo", () => {
  const ziel = join(leererOrt(), "klon");
  spawnSync("mkdir", ["-p", ziel]);
  git(ziel, "init", "-q", "-b", "trunk");
  git(ziel, "config", "test.marke", "bleibt");

  const r = anlegenMitEnv(ziel);

  assert.equal(r.status, 0, r.stderr);
  assert.equal(git(ziel, "config", "--get", "test.marke"), "bleibt", "kein zweites git init");
  assert.equal(git(ziel, "symbolic-ref", "--short", "HEAD"), "main");
  assert.equal(git(ziel, "rev-list", "--count", "HEAD"), "1");
  assert.equal((JSON.parse(r.stdout) as { git: { init: boolean } }).git.init, false);
});

test("anlegen: .git mit Commits oder .git neben anderen Einträgen wird abgelehnt, nichts wird geschrieben", () => {
  const mitCommit = join(leererOrt(), "a");
  spawnSync("mkdir", ["-p", mitCommit]);
  git(mitCommit, "init", "-q", "-b", "main");
  git(mitCommit, "-c", "user.name=x", "-c", "user.email=x@y.z", "commit", "-q", "--allow-empty", "-m", "alt");
  const r1 = anlegenMitEnv(mitCommit);
  assert.notEqual(r1.status, 0);
  assert.match(r1.stderr, /nicht leer/);
  assert.deepEqual(readdirSync(mitCommit), [".git"]);

  const mitDatei = join(leererOrt(), "b");
  spawnSync("mkdir", ["-p", mitDatei]);
  git(mitDatei, "init", "-q", "-b", "main");
  schreibe(mitDatei, { "notizen.txt": "da\n" });
  const r2 = anlegenMitEnv(mitDatei);
  assert.notEqual(r2.status, 0);
  assert.match(r2.stderr, /nicht leer/);
  assert.deepEqual(readdirSync(mitDatei).sort(), [".git", "notizen.txt"]);
});

test("angelegtes Brain: einrichten, pruefen und migrieren laufen ohne Handgriff", () => {
  const ziel = join(leererOrt(), "neu");
  assert.equal(anlegenMitEnv(ziel).status, 0);

  const umgebung: Record<string, string | undefined> = { ...process.env, BRAIN_REGISTRY: frischeRegistry() };
  delete umgebung.BRAIN_WURZEL;
  const lauf = (...args: string[]) =>
    spawnSync(join(ziel, "brain"), args, { cwd: ziel, encoding: "utf8", env: umgebung });
  const einrichten = lauf("einrichten", "--engine", ENGINE);
  assert.equal(einrichten.status, 0, einrichten.stderr);
  assert.equal(lauf("aufbereiten").status, 0);
  const pruefung = lauf("pruefen");
  assert.equal(pruefung.status, 0, pruefung.stderr + pruefung.stdout);
  const migration = lauf("migrieren");
  assert.equal(migration.status, 0, migration.stderr);
  assert.match(migration.stdout, /nichts zu tun/);
});

test("Skill brain-anlegen: meldet fehlendes Git, fragt vor jeder Einrichtung und nennt den Weg zum Nachholen", () => {
  const text = readFileSync(SKILL_ANLEGEN, "utf8");

  assert.match(text, /git\.vorhanden/);
  assert.match(text, /nie ungefragt/i);
  assert.match(text, /\.\/brain repo-einrichten/);
  assert.doesNotMatch(text, /Git einrichten\*\* im Zielordner, wenn die Kuratierenden zustimmen/);
  assert.match(text, /brain-anlegen\/v6/);
});

test("Skill brain-anlegen: ein vorhandenes Brain im Ziel führt zu brain-einrichten, ohne dessen Logik zu wiederholen", () => {
  const text = readFileSync(SKILL_ANLEGEN, "utf8");

  assert.match(text, /\.\/brain skill brain-einrichten/);
  assert.match(text, /frage, ob es auf diesem Rechner eingerichtet werden soll/);
  assert.doesNotMatch(
    text,
    /--name <name>` wählt einen Namen/,
    "Namens- und Registry-Details stehen nur in brain-einrichten",
  );
});

test("anlegen: unbekannte Option oder fehlender Wert → Aufruf-Hinweis, nichts wird angelegt", () => {
  const ziel = join(leererOrt(), "neues brain (3)");

  const r = brainCli(neuesRepo(), "anlegen", ziel, "--unbekannt", "x");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Aufruf/);
  assert.equal(existsSync(ziel), false);
});

test("anlegen: Zielpfad innerhalb der Engine → Abbruch, nichts wird angelegt", () => {
  const ziel = join(ENGINE, "brain-zielpfad-test-nicht-anlegen");

  const r = brainCli(neuesRepo(), "anlegen", ziel);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /liegt in der Engine/);
  assert.equal(existsSync(ziel), false);
});

test("repo-einrichten ohne Git auf dem Rechner (BRAIN_GIT=nein): Meldung, Exit 0, git.vorhanden false", () => {
  const ziel = join(leererOrt(), "ohne-git");
  assert.equal(anlegenMitEnv(ziel, { BRAIN_GIT: "nein" }).status, 0);

  const r = imBrain(ziel, ["repo-einrichten"], { BRAIN_GIT: "nein" });

  assert.equal(r.status, 0, r.stderr);
  assert.equal((JSON.parse(r.stdout) as { git: { vorhanden: boolean } }).git.vorhanden, false);
  assert.match(r.stderr, /Git ist auf diesem Rechner nicht vorhanden/);
});
