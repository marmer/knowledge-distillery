// Format-Modul (#367, #373): Das Layout eines Formats steht an einer Stelle; anlegen baut daraus.
// Die Sollstruktur kommt unabhängig aus dem leeren Fixture des Formats (fixtures/brain-format-2-leer),
// nicht aus einer zweiten Beschreibung im Test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { layout } from "../src/format.ts";
import { AKTUELLE_FORMAT_VERSION } from "../src/brain.ts";
import { baum, FIXTURES } from "./fixture-brain.ts";
import { neuesRepo, brainCli } from "./hilfen.ts";

const LEER = join(FIXTURES, "brain-format-2-leer");

test("layout(2) liefert die Sollstruktur des leeren Fixtures", () => {
  const soll = baum(LEER);

  const ist = layout(2);

  assert.deepEqual([...ist.ordner].sort(), soll.ordner);
  assert.deepEqual(ist.dateien, soll.dateien);
  assert.deepEqual(ist.links, soll.links);
  assert.deepEqual([...ist.ausfuehrbar].sort(), soll.ausfuehrbar);
  assert.deepEqual(ist.ausfuehrbar, ["brain"], "der Launcher ist die einzige ausführbare Datei");
});

test("layout(2) kennt kein arc42: der Bereich entsteht erst beim ersten Aufruf des arc42-Skills", () => {
  const alles = [...layout(2).ordner, ...Object.keys(layout(2).dateien)];

  assert.deepEqual(
    alles.filter((p) => p.startsWith("content/")),
    [],
  );
});

test("layout(2) enthält Launcher, Konfiguration mit Engine-Quelle, Vorlage-AGENTS.md und je Engine-Skill einen Stub", () => {
  const dateien = Object.keys(layout(2).dateien);

  for (const pfad of ["brain", "brain-konfig.json", "AGENTS.md", ".gitignore", ".gitattributes"])
    assert.ok(dateien.includes(pfad), pfad);
  assert.deepEqual(JSON.parse(layout(2).dateien["brain-konfig.json"] as string), { format: 2, "engine-quelle": "" });
  const namen = readdirSync(join(FIXTURES, "..", "skills"));
  const stubs = dateien.filter((p) => p.startsWith(".agents/skills/"));
  assert.equal(stubs.length, namen.length);
  assert.deepEqual(
    layout(2).links,
    Object.fromEntries(namen.map((n) => [`.claude/skills/${n}`, `../../.agents/skills/${n}`])),
    "je Stub ein Softlink unter .claude/skills auf den Stub unter .agents/skills",
  );
});

test("layout(2) enthält .gitattributes mit raw/** unter Git LFS (Spec #195, Ticket #199; ADR 0003)", () => {
  const gitattributes = layout(2).dateien[".gitattributes"] as string;

  assert.match(gitattributes, /^raw\/\*\* filter=lfs diff=lfs merge=lfs -text$/m);
});

test("layout kennt nur das aktuelle Format; Format 1 gibt es nur noch als Migrationsquelle", () => {
  assert.throws(() => layout(0), /Format 0/);
  assert.throws(() => layout(1), /Format 1/);
  assert.throws(() => layout(AKTUELLE_FORMAT_VERSION + 1), /Format/);
});

test("anlegen über den CLI → Struktur des Brains entspricht dem leeren Fixture des aktuellen Formats", () => {
  assert.equal(
    AKTUELLE_FORMAT_VERSION,
    2,
    "bei neuem Format: leeres Fixture dieser Version anlegen und hier verwenden",
  );
  const ziel = join(mkdtempSync(join(tmpdir(), "brain-ziel-")), "neu");

  const r = brainCli(neuesRepo(), "anlegen", ziel);

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(baum(ziel), baum(LEER), "das ganze Zielverzeichnis, nicht nur ein Ausschnitt");
  assert.deepEqual(baum(ziel).ausfuehrbar, ["brain"]);
});
