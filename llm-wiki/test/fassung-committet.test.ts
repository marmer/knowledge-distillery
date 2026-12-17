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
  assert.equal(liste[0].datei, "raw/fassungen/q/abc.md");
  assert.match(liste[0].meldung, /content\/quellen\/beispiel\.md/);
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

function seiteMitBelegen(resources: string[]): string {
  const belege = resources
    .map((r, i) => `  - id: q-${i}\n    resource: ${r}\n    x-brain-stelle: Abschnitt ${i}`)
    .join("\n");
  return `---\ntype: quelle\ntitle: Beispiel\ndescription: Eine Beispielseite\nsources:\n${belege}\ngenerated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\nText.\n`;
}

function repoOhneFassungen(dateien: Record<string, string>): string {
  const repo = neuesRepo(dateien);
  git(repo, "init", "-q");
  git(repo, "add", "content");
  git(repo, "commit", "-q", "-m", "Start");
  return repo;
}

test("fassung-committet sollte mehrere Belege auf dieselbe untracked Fassung als einen Befund melden", () => {
  const repo = repoOhneFassungen({
    "content/quellen/a.md": seiteMitBelegen(Array(5).fill("raw/fassungen/q/abc.md")),
    "content/quellen/b.md": seiteMitBelegen(["raw/fassungen/q/abc.md"]),
    "raw/fassungen/q/abc.md": "Quelle\n",
  });

  const liste = befunde(repo).filter((b) => b.regel === "fassung-committet");

  assert.equal(liste.length, 1);
  assert.match(liste[0].meldung, /2 Seite/);
});

test("fassung-committet sollte verschiedene untracked Fassungen je einmal melden", () => {
  const repo = repoOhneFassungen({
    "content/quellen/a.md": seiteMitBelegen(["raw/fassungen/q/eins.md", "raw/fassungen/q/zwei.md"]),
    "raw/fassungen/q/eins.md": "1\n",
    "raw/fassungen/q/zwei.md": "2\n",
  });

  const liste = befunde(repo).filter((b) => b.regel === "fassung-committet");

  assert.deepEqual(liste.map((b) => b.datei).sort(), ["raw/fassungen/q/eins.md", "raw/fassungen/q/zwei.md"]);
});

test("fassung-committet sollte bei vielen Seiten die Zahl nennen und kürzen", () => {
  const dateien: Record<string, string> = { "raw/fassungen/q/abc.md": "Q\n" };
  for (const n of [1, 2, 3, 4, 5]) dateien[`content/quellen/s${n}.md`] = seiteMitBelegen(["raw/fassungen/q/abc.md"]);
  const repo = repoOhneFassungen(dateien);

  const liste = befunde(repo).filter((b) => b.regel === "fassung-committet");

  assert.equal(liste.length, 1);
  assert.match(liste[0].meldung, /5 Seite\(n\).*und 2 weitere/);
});
