// Prüfregel fassung-committet: Eine in sources genannte lokale Fassung muss versioniert sein.
// Hintergrund (Retro 2026-12-10, Befund P1 in MR 435): Eine Fassung lag untracked, die Quellenseite
// war committet – der Ingest galt als fertig, die Fassung fehlte im Commit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { neuesRepo, brainCli } from "./hilfen.ts";

type Befund = { regel: string; datei: string; meldung: string };

function seite(resource: string): string {
  return `---
type: quelle
title: Beispiel
description: Eine Beispielseite
sources:
  - id: q-1
    resource: ${resource}
    x-brain-stelle: Abschnitt 0
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

Text.
`;
}

function git(repo: string, ...argumente: string[]): void {
  const r = spawnSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...argumente], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
}

/** Repo mit der Seite und der Fassung auf der Platte; `fassungVersioniert` entscheidet, ob die Fassung im Start-Commit liegt. */
function repoMitFassung(fassungVersioniert: boolean): string {
  const repo = neuesRepo({
    "content/quellen/beispiel.md": seite("raw/fassungen/q/abc.md"),
    "raw/fassungen/q/abc.md": "Quelle\n",
  });
  git(repo, "init", "-q");
  git(repo, "add", fassungVersioniert ? "-A" : "content/quellen/beispiel.md");
  git(repo, "commit", "-q", "-m", "Start");
  return repo;
}

function befunde(repo: string): Befund[] {
  const r = brainCli(repo, "pruefen");
  return JSON.parse(r.stdout) as Befund[];
}

test("versionierte Fassung → kein Befund", () => {
  const repo = repoMitFassung(true);

  const liste = befunde(repo).filter((b) => b.regel === "fassung-committet");

  assert.deepEqual(liste, []);
});

test("Fassung liegt untracked → genau ein Befund mit Lösungshinweis", () => {
  const repo = repoMitFassung(false);

  const liste = befunde(repo).filter((b) => b.regel === "fassung-committet");

  assert.equal(liste.length, 1);
  assert.equal(liste[0].datei, "content/quellen/beispiel.md");
  assert.match(liste[0].meldung, /raw\/fassungen\/q\/abc\.md/);
  assert.match(liste[0].meldung, /git add/);
});

test("staged, aber noch nicht committet → kein Befund (der Commit holt sie nach)", () => {
  const repo = repoMitFassung(false);
  git(repo, "add", "raw/fassungen/q/abc.md");

  const liste = befunde(repo).filter((b) => b.regel === "fassung-committet");

  assert.deepEqual(liste, []);
});

test("URLs in sources bleiben unberührt", () => {
  const repo = neuesRepo({ "content/quellen/beispiel.md": seite("https://example.org/quelle") });

  const liste = befunde(repo).filter((b) => b.regel === "fassung-committet");

  assert.deepEqual(liste, []);
});

test("ohne Git-Repository → keine Befunde (Regel entfällt)", () => {
  const repo = neuesRepo({
    "content/quellen/beispiel.md": seite("raw/fassungen/q/abc.md"),
    "raw/fassungen/q/abc.md": "Quelle\n",
  });

  const liste = befunde(repo).filter((b) => b.regel === "fassung-committet");

  assert.deepEqual(liste, []);
});
