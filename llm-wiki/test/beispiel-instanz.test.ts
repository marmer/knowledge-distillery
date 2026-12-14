// Beispiel-Instanz (#376): vollständige, rein synthetische Brain-Wurzel unter beispiele/leitstand-sued/.
// Sie ist kein Fixture (kein Testmaterial für Randfälle), sondern ein lauffähiges Beispiel mit Anleitung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gibtEs, lies, brainCli } from "./hilfen.ts";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const BEISPIEL = join(REPO, "beispiele", "leitstand-sued");

/** Arbeitskopie, damit kein Befehl das eingecheckte Beispiel verändert. */
function kopie(): string {
  const wurzel = mkdtempSync(join(tmpdir(), "brain-beispiel-"));
  cpSync(BEISPIEL, wurzel, { recursive: true, verbatimSymlinks: true });
  return wurzel;
}

function dateien(ordner: string): string[] {
  if (!existsSync(ordner)) return [];
  return readdirSync(ordner, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name));
}

test("pruefen auf der Beispiel-Instanz → keine Befunde", () => {
  const r = brainCli(kopie(), "pruefen");

  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), []);
});

test("die Beispiel-Instanz ist ein Brain im aktuellen Format mit Ziel-Seite, Protokollen und Quellen", () => {
  const brain = kopie();

  assert.equal(JSON.parse(lies(brain, "brain-konfig.json")).format, 2);
  assert.match(lies(brain, "content/ziel.md"), /^type: ziel$/m);
  assert.ok(dateien(join(brain, "protokoll")).length >= 2, "mindestens zwei Protokolleinträge");
  assert.ok(dateien(join(brain, "raw", "fassungen")).length >= 5, "synthetische Rohquellen mit Fassungen");
  assert.ok(dateien(join(brain, "content", "quellen")).length >= 4, "ingestierte Quellenseiten");
});

test("Anleitung, mindestens drei Nutzungsszenarien und eine Beispiel-Retro sind enthalten", () => {
  const brain = kopie();

  assert.ok(gibtEs(brain, "ANLEITUNG.md"), "Anleitung fehlt");
  const szenarien = lies(brain, "SZENARIEN.md").match(/^## Szenario \d+/gm) ?? [];
  assert.ok(szenarien.length >= 3, `nur ${szenarien.length} Szenarien`);
  const retros = dateien(join(brain, "content", "retro")).filter((p) => !p.endsWith("index.md"));
  assert.ok(retros.length >= 1, "Beispiel-Retro fehlt");
  assert.match(readFileSync(retros[0], "utf8"), /^type: retro$/m);
});

test("der abgeleitete Changelog führt Engine-Änderungen auf, neueste oben", () => {
  const brain = kopie();

  const text = lies(brain, "CHANGELOG.md");

  assert.match(text, /Erzeugt von \.\/brain aufbereiten/);
  assert.ok(text.indexOf("MR !474") < text.indexOf("MR !473"), "neueste Änderung zuerst");
  assert.match(text, /\(MR !474, Ticket #376\)/);
});
