// Brain-Zugang (#363, ADR 0007): Prüfung der Format-Version einmalig im CLI-Einstieg.
// Testdaten: minimales synthetisches Brain (nur Konfiguration, raw/, content/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { oeffne } from "../src/brain.ts";
import { brainCli, gibtEs, neuesRepo, schreibe } from "./hilfen.ts";

/** Art der Ablehnung beim Öffnen (undefined = geöffnet). */
const ablehnungsart = (repo: string, modus: "lesen" | "schreiben") => {
  const r = oeffne(repo, modus);
  return "grund" in r ? r.art : undefined;
};

const brainMit = (konfig: string | null) => {
  const repo = neuesRepo();
  if (konfig === null) rmSync(join(repo, "brain-konfig.json"));
  else schreibe(repo, { "brain-konfig.json": konfig });
  return repo;
};

test("Brain im aktuellen Format (2) läuft unverändert", () => {
  const r = brainCli(brainMit('{"format": 2}'), "fassungen");
  assert.equal(r.code, 0, r.stderr);
});

test("Brain im vorherigen Format (1, im Fenster): lesen geht, schreiben meldet „bitte migrieren“", () => {
  const repo = brainMit(null);
  schreibe(repo, { "wiki-konfig.json": '{"format": 1}' });

  assert.equal(brainCli(repo, "kennzahlen").code, 0);
  const r = brainCli(repo, "protokoll", "text");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /bitte migrieren/);
  assert.equal(gibtEs(repo, "protokoll"), false);
});

test("Zu neue Version → abgelehnt mit Begründung, Exit-Code ungleich 0", () => {
  const r = brainCli(brainMit('{"format": 99}'), "pruefen");
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Format 99/);
  assert.match(r.stderr, /neuere Engine/);
});

test("Zu alte Version (außerhalb des Fensters) → abgelehnt", () => {
  const r = brainCli(brainMit('{"format": 0}'), "pruefen");
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Format-Version/);
});

test("Unbekannte Version (kein Zahlenwert) → abgelehnt", () => {
  const r = brainCli(brainMit('{"format": "zwei"}'), "pruefen");
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /format/);
});

test("Fehlende oder kaputte Konfiguration → abgelehnt", () => {
  assert.notEqual(brainCli(brainMit(null), "pruefen").code, 0);
  const r = brainCli(brainMit("{kaputt"), "pruefen");
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /JSON/);
});

test("Abgelehntes Brain: schreibende Befehle ändern nichts", () => {
  const repo = brainMit('{"format": 99}');
  const r = brainCli(repo, "protokoll", "text");
  assert.notEqual(r.code, 0);
  assert.equal(gibtEs(repo, "protokoll"), false);
});

test("anlegen braucht kein Brain und schreibt die Konfiguration im aktuellen Format", () => {
  const ziel = join(mkdtempSync(join(tmpdir(), "brain-ziel-")), "neu");
  const r = brainCli(brainMit(null), "anlegen", ziel);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(ziel, "brain-konfig.json"), "utf8")), {
    format: 2,
    "engine-quelle": "",
  });
  assert.equal(brainCli(ziel, "fassungen").code, 0, "das neu angelegte Brain läuft");
});

test("Ablehnung trägt eine maschinenlesbare Art (kein Abgleich am Meldungstext)", () => {
  assert.equal(ablehnungsart(brainMit(null), "lesen"), "kein-brain");
  assert.equal(ablehnungsart(brainMit("{kaputt"), "lesen"), "konfiguration");
  assert.equal(ablehnungsart(brainMit('{"format": "zwei"}'), "lesen"), "konfiguration");
  assert.equal(ablehnungsart(brainMit('{"format": 99}'), "lesen"), "fenster");
  assert.equal(ablehnungsart(brainMit('{"format": 2}'), "schreiben"), undefined);

  const format1 = brainMit(null);
  schreibe(format1, { "wiki-konfig.json": '{"format": 1}' });
  assert.equal(ablehnungsart(format1, "lesen"), undefined);
  assert.equal(ablehnungsart(format1, "schreiben"), "migrieren");
});

test("Engine-Befehle typecheck und stil laufen ohne Brain (die Wurzel des Engine-Repos ist kein Brain, ADR 0007)", () => {
  const repo = brainMit(null);
  schreibe(repo, {
    "beispiel/package.json": '{\n  "type": "module"\n}\n',
    "beispiel/gut.ts": "export const a: number = 1;\n",
  });

  assert.equal(brainCli(repo, "typecheck", "beispiel").code, 0);
  assert.equal(brainCli(repo, "stil", "beispiel").code, 0);
});

test("Brain-Befehle verlangen weiter ein Brain, auch wenn typecheck und stil keines brauchen", () => {
  const r = brainCli(brainMit(null), "pruefen");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Kein Brain/);
});

test("Konfiguration, die kein JSON-Objekt ist (Liste) → abgelehnt mit klarer Meldung", () => {
  const r = brainCli(brainMit("[1, 2]"), "pruefen");
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /muss ein JSON-Objekt sein/);
});
