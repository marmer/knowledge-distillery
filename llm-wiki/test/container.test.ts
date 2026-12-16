import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BRAIN_CLI, lies, neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

test("erzeugte Dateien gehören der aufrufenden Person, nicht root", (t) => {
  const aufrufer = process.env.BRAIN_AUFRUFER_UID;
  if (aufrufer === undefined) return t.skip("nicht über ./brain test gestartet");
  const repo = neuesRepo({ "raw/a.md": "a\n" });

  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");

  for (const datei of [e.fassung, "raw/quellenregister.json"]) {
    assert.equal(statSync(join(repo, datei)).uid, Number(aufrufer), datei);
  }
});

test("auch Auszüge und abgeleitete Seiten (aufbereiten) gehören der aufrufenden Person", (t) => {
  const aufrufer = process.env.BRAIN_AUFRUFER_UID;
  if (aufrufer === undefined) return t.skip("nicht über ./brain test gestartet");
  const repo = neuesRepo({ "raw/a.md": "# A\n\nText\n" });
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");

  const auszug = brainCli(repo, "auszug", e.fassung).stdout.trim();
  brainCli(repo, "aufbereiten");

  for (const datei of [auszug, "content/index.md", "content/pruefkorb.md"]) {
    assert.equal(statSync(join(repo, datei)).uid, Number(aufrufer), datei);
  }
});

test("Startskript auf dem Rechner: Container läuft als aufrufende Person (--user uid:gid), nicht als root", () => {
  const repo = neuesRepo({
    "llm-wiki/Dockerfile": "FROM scratch\n",
    "llm-wiki/package.json": "{}\n",
    "llm-wiki/package-lock.json": "{}\n",
    "docker-attrappe":
      '#!/bin/sh\ncase "$1" in\n  run) shift; printf \'%s\\n\' "$@" > "$(dirname "$0")/run.txt" ;;\nesac\nexit 0\n',
  });
  copyFileSync(BRAIN_CLI, join(repo, "brain"));
  chmodSync(join(repo, "docker-attrappe"), 0o755);
  const env = { ...process.env, BRAIN_IM_CONTAINER: "", BRAIN_DOCKER: join(repo, "docker-attrappe") };

  const r = spawnSync(join(repo, "brain"), ["fassungen"], { cwd: repo, env, encoding: "utf8" });

  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(repo, "run.txt")));
  const run = readFileSync(join(repo, "run.txt"), "utf8").split("\n");
  const nutzer = run[run.indexOf("--user") + 1];
  assert.equal(nutzer, `${process.getuid!()}:${process.getgid!()}`);
  assert.notEqual(nutzer.split(":")[0], "0");
});

test("ohne Docker: klare Meldung „nicht geprüft“ und Exit-Code ungleich 0", () => {
  const env = { ...process.env, BRAIN_IM_CONTAINER: "", BRAIN_DOCKER: "/gibt/es/nicht/docker" };

  const r = spawnSync(BRAIN_CLI, ["test"], { env, encoding: "utf8" });

  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /nicht geprüft/);
  assert.match(r.stderr, /Docker/);
});

test("Startskript reicht BRAIN_WURZEL an den Container weiter, damit Tests isoliert bleiben", () => {
  const repo = neuesRepo({
    "llm-wiki/Dockerfile": "FROM scratch\n",
    "llm-wiki/package.json": "{}\n",
    "llm-wiki/package-lock.json": "{}\n",
    "docker-attrappe": '#!/bin/sh\nenv | sort > "$(dirname "$0")/env.txt"\nexit 0\n',
  });
  copyFileSync(BRAIN_CLI, join(repo, "brain"));
  chmodSync(join(repo, "docker-attrappe"), 0o755);
  const env = {
    ...process.env,
    BRAIN_IM_CONTAINER: "",
    BRAIN_DOCKER: join(repo, "docker-attrappe"),
    BRAIN_WURZEL: repo,
  };

  const r = spawnSync(join(repo, "brain"), ["fassungen"], { cwd: repo, env, encoding: "utf8" });

  assert.equal(r.status, 0, r.stderr);
  assert.ok(
    readFileSync(join(repo, "env.txt"), "utf8").split("\n").includes(`BRAIN_WURZEL=${repo}`),
    "BRAIN_WURZEL fehlt im Container; ohne sie nimmt das Werkzeug das --workdir-Repo statt der Testwurzel",
  );
});

// Werkzeug-Image (Ticket #67): ./brain test und ./brain typecheck bauen und starten die Stufe `test`, die
// TypeScript trägt. Alle anderen Befehle nehmen das Laufzeit-Image (letzte Stufe, ohne TypeScript). Beide
// Tags tragen den Namen der Stufe, damit nie das falsche Image wiederverwendet wird.
function dockerAttrappe(repo: string): void {
  writeFileSync(
    join(repo, "docker-attrappe"),
    '#!/bin/sh\nd="$(dirname "$0")"\ncase "$1" in\n' +
      "  version) echo 29.0.0 ;;\n" +
      "  image) exit 1 ;;\n" +
      '  build) printf \'%s\\n\' "$@" > "$d/build.txt" ;;\n' +
      '  run) printf \'%s\\n\' "$@" > "$d/run.txt" ;;\n' +
      "esac\nexit 0\n",
  );
  chmodSync(join(repo, "docker-attrappe"), 0o755);
}

function brainMitAttrappe(repo: string, argumente: string[]) {
  copyFileSync(BRAIN_CLI, join(repo, "brain"));
  const env = { ...process.env, BRAIN_IM_CONTAINER: "", BRAIN_DOCKER: join(repo, "docker-attrappe") };
  return spawnSync(join(repo, "brain"), argumente, { cwd: repo, env, encoding: "utf8" });
}

function werkzeugStand(repo: string): string {
  const hash = createHash("sha256");
  for (const datei of ["Dockerfile", "package.json", "package-lock.json"]) {
    hash.update(readFileSync(join(repo, "llm-wiki", datei)));
  }
  return hash.digest("hex").slice(0, 12);
}

function werkzeugRepo(): string {
  const repo = neuesRepo({
    "llm-wiki/Dockerfile": "FROM scratch\n",
    "llm-wiki/package.json": "{}\n",
    "llm-wiki/package-lock.json": "{}\n",
  });
  dockerAttrappe(repo);
  return repo;
}

function argumentNach(zeilen: string[], schalter: string): string | undefined {
  const index = zeilen.indexOf(schalter);
  return index === -1 ? undefined : zeilen[index + 1];
}

test("./brain sollte bei test die Stufe test (mit TypeScript) unter eigenem Tag bauen und starten", () => {
  const repo = werkzeugRepo();

  const r = brainMitAttrappe(repo, ["test"]);

  assert.equal(r.status, 0, r.stderr);
  const build = lies(repo, "build.txt").split("\n");
  const tag = `llm-wiki-werkzeug-test:${werkzeugStand(repo)}`;
  assert.equal(argumentNach(build, "--target"), "test");
  assert.equal(argumentNach(build, "--tag"), tag);
  assert.ok(lies(repo, "run.txt").split("\n").includes(tag), "der Lauf nimmt das Test-Image");
});

test("./brain sollte bei typecheck ebenfalls die Stufe test nutzen, weil tsc dort liegt", () => {
  const repo = werkzeugRepo();

  const r = brainMitAttrappe(repo, ["typecheck"]);

  assert.equal(r.status, 0, r.stderr);
  const build = lies(repo, "build.txt").split("\n");
  assert.equal(argumentNach(build, "--target"), "test");
  assert.equal(argumentNach(build, "--tag"), `llm-wiki-werkzeug-test:${werkzeugStand(repo)}`);
});

test("./brain sollte bei anderen Befehlen (z. B. fassungen) das Laufzeit-Image (Stufe werkzeug) nehmen, nie das Test-Image", () => {
  const repo = werkzeugRepo();

  const r = brainMitAttrappe(repo, ["fassungen"]);

  assert.equal(r.status, 0, r.stderr);
  const build = lies(repo, "build.txt").split("\n");
  const tag = `llm-wiki-werkzeug:${werkzeugStand(repo)}`;
  assert.equal(argumentNach(build, "--target"), "werkzeug");
  assert.equal(argumentNach(build, "--tag"), tag);
  assert.ok(lies(repo, "run.txt").split("\n").includes(tag));
});
