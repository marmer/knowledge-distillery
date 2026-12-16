// Belegabdeckung (Schema, „Belegabdeckung“): Befund beleg-fehlt in ./brain pruefen (Seite und Fundstelle),
// Abdeckung in ./brain kennzahlen und die Beschränkung von pruefen/hinweise auf geänderte Seiten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Hinweis = { regel: string; datei: string; meldung: string };
type Kennzahlen = {
  belegabdeckung: {
    einheiten: number;
    belegt: number;
    anteil: number;
    seiten: { datei: string; einheiten: number; belegt: number }[];
  };
};

function seite(koerper: string, type = "komponente"): string {
  return `---
type: ${type}
title: Seite
description: Eine Seite
sources:
  - id: q-1
    resource: raw/fassungen/q/abc.md
    x-brain-stelle: Abschnitt 0
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${koerper}`;
}

const GRUND = { "raw/fassungen/q/abc.md": "Quelle\n" };

function beleghinweise(dateien: Record<string, string>): Hinweis[] {
  const repo = neuesRepo({ ...GRUND, ...dateien });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const r = brainCli(repo, "pruefen");
  const funde = JSON.parse(r.stdout) as Hinweis[];
  assert.equal(r.code, funde.length === 0 ? 0 : 1, r.stderr);
  return funde.filter((h) => h.regel === "beleg-fehlt");
}

test("beleg-fehlt ist ein Befund von pruefen (Exit-Code 1), kein Hinweis mehr", () => {
  const repo = neuesRepo({ ...GRUND, "content/komponenten/a.md": seite("## A\n\nUnbelegt.\n") });
  brainCli(repo, "aufbereiten");

  assert.equal(brainCli(repo, "pruefen").code, 1);
  assert.deepEqual(
    (JSON.parse(brainCli(repo, "hinweise").stdout) as Hinweis[]).filter((h) => h.regel === "beleg-fehlt"),
    [],
  );
});

test("Absatz, Listenelement und Tabellenzeile ohne Fußnote → je ein Befund beleg-fehlt mit Seite und Zeile", () => {
  const liste = beleghinweise({
    "content/komponenten/a.md": seite(
      [
        "Einleitung ohne Beleg.",
        "",
        "## Aufgabe",
        "",
        "Belegt.[^q-1]",
        "",
        "Unbelegter Absatz.",
        "",
        "- Belegt.[^q-1]",
        "- Unbelegtes Listenelement",
        "",
        "| Name | Wert |",
        "|---|---|",
        "| a | belegt[^q-1] |",
        "| b | unbelegt |",
        "",
        "[^q-1]: Quelle",
        "",
      ].join("\n"),
    ),
  });

  const meinen = liste.filter((h) => h.datei === "content/komponenten/a.md");
  assert.equal(meinen.length, 3, JSON.stringify(meinen));
  // Der Rumpf beginnt in Zeile 15 (nach 13 Zeilen Frontmatter, darunter das abgeleitete Stufenfeld und einer Leerzeile).
  assert.match(meinen[0].meldung, /Zeile 21 \(Absatz\).*Unbelegter Absatz/);
  assert.match(meinen[1].meldung, /Zeile 24 \(Listenelement\)/);
  assert.match(meinen[2].meldung, /Zeile 29 \(Tabellenzeile\)/);
});

test("Ausnahmen: Überschrift, Callout, Marke, reine Linkliste, Fußnotendefinition, Einleitung, Überblick, Einschätzung", () => {
  const liste = beleghinweise({
    "content/komponenten/a.md": seite(
      [
        "Einleitung ohne Beleg.",
        "",
        "## Überblick",
        "",
        "Allgemeines ohne Beleg.",
        "",
        "### Unterabschnitt",
        "",
        "Auch noch Überblick.",
        "",
        "## Aufgabe",
        "",
        "> [!info] Hinweis",
        "> Ein Kasten ohne Beleg.",
        "",
        "Ohne Fußnote, aber markiert.",
        "",
        "> [!unbelegt] Nicht belegt: Termin",
        "> Grund: keine Stelle.",
        "",
        "Siehe:",
        "",
        "- [B](/komponenten/b.md)",
        "- [C](/komponenten/c.md)",
        "",
        "## Einschätzung",
        "",
        "Meine Meinung.",
        "",
        "## Fassungen",
        "",
        "- raw/fassungen/q/abc.md – erkannt 2026-01-01",
        "",
        "## Siehe auch",
        "",
        "- [B](/komponenten/b.md), [C](/komponenten/c.md)",
        "",
        "[^q-1]: Quelle",
        "",
      ].join("\n"),
    ),
  });

  assert.deepEqual(liste, []);
});

test("Antwort-, Ziel-, Prüfkorb- und Retro-Seiten sind nicht betroffen; Quellenseiten schon", () => {
  const koerper = "## Abschnitt\n\nUnbelegt.\n";
  const liste = beleghinweise({
    "content/antworten/f.md": seite(koerper, "antwort"),
    "content/ziel.md": seite(koerper, "ziel"),
    "content/retro/r.md": seite(koerper, "retro"),
    "content/quellen/q.md": seite(koerper, "quelle"),
  });

  assert.deepEqual(
    liste.map((h) => h.datei),
    ["content/quellen/q.md"],
  );
});

test("kennzahlen → Belegabdeckung gesamt und je Seite", () => {
  const repo = neuesRepo({
    ...GRUND,
    "content/komponenten/a.md": seite("## A\n\nBelegt.[^q-1]\n\nNicht.\n\n[^q-1]: Quelle\n"),
    "content/komponenten/b.md": seite("## B\n\nBelegt.[^q-1]\n\n[^q-1]: Quelle\n"),
    "content/komponenten/c.md": seite("Nur Einleitung.\n"),
  });
  brainCliJson(repo, "aufbereiten");

  const k = brainCliJson<Kennzahlen>(repo, "kennzahlen").belegabdeckung;

  assert.equal(k.einheiten, 3);
  assert.equal(k.belegt, 2);
  assert.equal(k.anteil, 0.67);
  assert.deepEqual(k.seiten, [
    { datei: "content/komponenten/a.md", einheiten: 2, belegt: 1 },
    { datei: "content/komponenten/b.md", einheiten: 1, belegt: 1 },
  ]);
});

function gitRepo(dateien: Record<string, string>): string {
  const repo = neuesRepo({ ...GRUND, ...dateien });
  const git = (...a: string[]) => {
    const r = spawnSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  git("init", "-q");
  brainCli(repo, "aufbereiten");
  git("add", "-A");
  git("commit", "-q", "-m", "Start");
  return repo;
}

function dateien(r: { stdout: string }): string[] {
  return (JSON.parse(r.stdout) as Hinweis[]).map((h) => h.datei);
}

test("pruefen und hinweise mit --geaendert → nur Seiten, die seit dem letzten Commit geändert oder neu sind", () => {
  const defekt = (n: string) => seite(`Siehe [x](/fehlt/${n}.md).\n\n## A\n\nUnbelegt.\n`);
  const repo = gitRepo({
    "content/komponenten/a.md": defekt("a"),
    "content/komponenten/b.md": defekt("b"),
  });
  assert.deepEqual(dateien(brainCli(repo, "pruefen", "--geaendert")), []);
  assert.deepEqual(dateien(brainCli(repo, "hinweise", "--geaendert")), []);

  schreibe(repo, {
    "content/komponenten/a.md": defekt("a2"),
    "content/komponenten/c.md": defekt("c"),
  });

  assert.deepEqual(
    [...new Set(dateien(brainCli(repo, "pruefen", "--geaendert")))],
    ["content/komponenten/a.md", "content/komponenten/c.md"],
  );
  assert.deepEqual(dateien(brainCli(repo, "hinweise", "--geaendert")), [
    "content/komponenten/a.md",
    "content/komponenten/c.md",
  ]); // verwaist
  assert.equal(dateien(brainCli(repo, "pruefen")).includes("content/komponenten/b.md"), true);
});

test("--geaendert ohne Git-Repo oder zusammen mit Seiten → Abbruch", () => {
  const ohneGit = neuesRepo({ ...GRUND, "content/komponenten/a.md": seite("Text.\n") });
  const r = brainCli(ohneGit, "pruefen", "--geaendert");
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Git/);

  const repo = gitRepo({ "content/komponenten/a.md": seite("Text.\n") });
  const zusammen = brainCli(repo, "pruefen", "--geaendert", "content/komponenten/a.md");
  assert.notEqual(zusammen.code, 0);
  assert.match(zusammen.stderr, /--geaendert/);
});

test("beleg-fehlt sollte einen Listenpunkt mit Doppelpunkt ohne Unterliste als Aussage melden", () => {
  const liste = beleghinweise({
    "content/komponenten/a.md": seite(["## Aufgabe", "", "- Siehe die Lage:", ""].join("\n")),
  });

  const meinen = liste.filter((h) => h.datei === "content/komponenten/a.md");
  assert.equal(meinen.length, 1, JSON.stringify(meinen));
  assert.match(meinen[0].meldung, /\(Listenelement\)/);
  assert.match(meinen[0].meldung, /Siehe die Lage:/);
});

test("beleg-fehlt sollte verschachtelte Unterpunkte einzeln und Absätze im Zitat eines Listenpunkts melden", () => {
  const liste = beleghinweise({
    "content/komponenten/a.md": seite(
      [
        "## Aufgabe",
        "",
        "- Oberpunkt mit Beleg[^q-1]",
        "  - Unterpunkt ohne Beleg",
        "  - Unterpunkt mit Beleg[^q-1]",
        "- Oberpunkt mit Zitat:",
        "  > Zitat im Kasten ohne Beleg",
        "",
        "[^q-1]: Quelle",
        "",
      ].join("\n"),
    ),
  });

  const meinen = liste.filter((h) => h.datei === "content/komponenten/a.md");
  assert.equal(meinen.length, 3, JSON.stringify(meinen));
  assert.equal(meinen.filter((h) => /\(Listenelement\)/.test(h.meldung)).length, 2);
  assert.ok(meinen.some((h) => /Unterpunkt ohne Beleg/.test(h.meldung)));
  assert.ok(meinen.some((h) => /\(Absatz\).*Zitat im Kasten/.test(h.meldung)));
});
