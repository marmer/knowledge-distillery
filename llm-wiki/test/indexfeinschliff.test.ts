// Feinschliff gestufte Indizes: Sortierung nach Schlüssel, lesbare Bezeichnungen, Löschschutz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { lies, neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

function seite(title: string, type = "komponente", extra = ""): string {
  return `---
type: ${type}
title: ${JSON.stringify(title)}
description: Beschreibung von ${title}
sources: []
${extra}generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

Text.
`;
}

function ziel(grenze?: number): string {
  const feld = grenze === undefined ? "" : `x-brain-index-grenze: ${grenze}\n`;
  return seite("Ziel", "ziel", `x-brain-ziel-stand: 1\n${feld}`);
}

function bereich(namen: string[]): Record<string, string> {
  return Object.fromEntries(namen.map((n, i) => [`content/komponenten/k${i}.md`, seite(n)]));
}

function eintraege(text: string): string[] {
  return text.split("\n").filter((z) => z.startsWith("* ["));
}

function teilIndizes(repo: string): string[] {
  return readdirSync(join(repo, "content/komponenten"), { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith("index-"))
    .map((e) => `content/komponenten/${e.name}/index.md`)
    .sort();
}

const namen = (repo: string) => teilIndizes(repo).map((d) => d.split("/").at(-2)!);

function befunde(repo: string): unknown[] {
  return JSON.parse(brainCli(repo, "pruefen").stdout);
}

test("Zeichen ohne Zerlegung (ø, æ, kyrillisch): Bereichsnamen eindeutig, keine Überlappung, zweiter Lauf ohne Änderung", () => {
  const titel = [
    "Øl",
    "Ølkanne",
    "Øre",
    "Æther",
    "Ærger",
    "Ægir",
    "Жук",
    "Щ",
    "Ёж",
    "Oben",
    "Olaf",
    "Ost",
    "Zebra",
    "Zorro",
  ];
  const repo = neuesRepo({ "content/ziel.md": ziel(2), ...bereich(titel) });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const n = namen(repo);
  assert.equal(new Set(n).size, n.length);
  assert.equal(eintraege(lies(repo, "content/komponenten/index.md")).length, n.length);
  const alle = teilIndizes(repo).flatMap((d) => eintraege(lies(repo, d)));
  assert.equal(alle.length, titel.length);
  assert.equal(new Set(alle).size, alle.length);
  assert.deepEqual(befunde(repo), []);
  assert.deepEqual(brainCliJson(repo, "aufbereiten"), []);
});

test("Rein numerische oder nicht-lateinische Titel: lesbare Bezeichnung statt ###, Ordnername ohne Nullketten", () => {
  const repo = neuesRepo({ "content/ziel.md": ziel(2), ...bereich(["1", "2", "10", "20", "30", "Жук", "Щука", "Ёж"]) });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const text = [...teilIndizes(repo), "content/komponenten/index.md"].map((d) => lies(repo, d)).join("\n");
  assert.doesNotMatch(text, /#{3,}/);
  assert.match(lies(repo, "content/komponenten/index.md"), /0-9|Sonstige/);
  assert.ok(
    namen(repo).every((x) => !/000/.test(x)),
    namen(repo).join(","),
  );
  assert.deepEqual(befunde(repo), []);
  assert.deepEqual(brainCliJson(repo, "aufbereiten"), []);
});

test("Ordner mit zu vielen Unterordnern und ohne eigene Seiten bleibt ungeteilt und löst sucheNoetig aus", () => {
  const dateien: Record<string, string> = { "content/ziel.md": ziel(3) };
  for (const n of ["a", "b", "c", "d", "e"]) dateien[`content/komponenten/${n}/x.md`] = seite(`Seite ${n}`);
  const repo = neuesRepo(dateien);
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  assert.deepEqual(teilIndizes(repo), []);
  assert.equal(eintraege(lies(repo, "content/komponenten/index.md")).length, 5);
  const k = brainCliJson<{ navigation: { sucheNoetig: boolean } }>(repo, "kennzahlen");
  assert.equal(k.navigation.sucheNoetig, true);
});

test("Veralteter Unter-Index-Ordner mit fremden Dateien wird nicht gelöscht", () => {
  const kopf = "---\ntitle: Alt\ndescription: Alt\nx-brain-index-teil: true\n---\n\n";
  const repo = neuesRepo({
    "content/ziel.md": ziel(),
    ...bereich(["Anton"]),
    "content/komponenten/index-a-b/index.md": kopf,
    "content/komponenten/index-a-b/notiz.txt": "wichtig",
    "content/komponenten/index-c-d/index.md": kopf,
  });
  const r = brainCli(repo, "aufbereiten");
  assert.equal(r.code, 0);
  assert.ok(existsSync(join(repo, "content/komponenten/index-a-b/notiz.txt")));
  assert.match(r.stderr, /index-a-b/);
  assert.ok(!existsSync(join(repo, "content/komponenten/index-c-d")));
});

test("Hilfe nennt das Feld x-brain-index-grenze", () => {
  assert.match(brainCli(neuesRepo(), "--help").stdout, /x-brain-index-grenze/);
});
