// Einlesen der Registry-Datei (ladeRegistry): jede Prüfung eines Eintrags hat einen Negativfall mit klarer Meldung,
// die Eintragsnummer steht im Befund; ein vollständiger Eintrag bleibt mit allen optionalen Feldern erhalten.
// Jeder Test nimmt eine eigene Datei in einem temporären Ordner; die echte Registry des Rechners bleibt unberührt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ladeRegistry } from "../src/registry.ts";

const datei = (inhalt: unknown): string => {
  const pfad = join(mkdtempSync(join(tmpdir(), "reg-einlesen-")), "registry.json");
  writeFileSync(pfad, JSON.stringify(inhalt));
  return pfad;
};
const eintrag = (mehr: object = {}) => ({ name: "alpha", wurzel: "/b/alpha", ...mehr });

test("ladeRegistry sollte bei einer fehlenden Datei abbrechen und deren Ort nennen", () => {
  const pfad = join(mkdtempSync(join(tmpdir(), "reg-einlesen-")), "fehlt.json");

  assert.throws(() => ladeRegistry(pfad), /Keine Registry gefunden: .*fehlt\.json/);
});

test("ladeRegistry sollte bei fehlender Liste brains abbrechen", () => {
  const pfad = datei({ version: 1 });

  assert.throws(() => ladeRegistry(pfad), /Feld "brains" \(Liste\) fehlt/);
});

test("ladeRegistry sollte bei einem JSON-Wert ohne Objekt (null) mit fehlender Liste brains abbrechen", () => {
  const pfad = datei(null);

  assert.throws(() => ladeRegistry(pfad), /Feld "brains" \(Liste\) fehlt/);
});

test("ladeRegistry sollte einen Eintrag ohne gültigen Namen unter seiner Nummer melden", () => {
  const pfad = datei({ brains: [eintrag(), eintrag({ name: "Beta Zwei" })] });

  assert.throws(() => ladeRegistry(pfad), /Eintrag 2: Name fehlt oder ist ungültig/);
});

test("ladeRegistry sollte einen Eintrag, der kein Objekt ist, als Eintrag ohne Namen melden", () => {
  const pfad = datei({ brains: [5] });

  assert.throws(() => ladeRegistry(pfad), /Eintrag 1: Name fehlt oder ist ungültig/);
});

test("ladeRegistry sollte eine relative wurzel ablehnen", () => {
  const pfad = datei({ brains: [eintrag({ wurzel: "relativ/alpha" })] });

  assert.throws(() => ladeRegistry(pfad), /wurzel muss ein absoluter lokaler Pfad sein/);
});

test("ladeRegistry sollte eine leere gruppe ablehnen", () => {
  const pfad = datei({ brains: [eintrag({ gruppe: "" })] });

  assert.throws(() => ladeRegistry(pfad), /gruppe muss ein nichtleerer Text sein/);
});

test("ladeRegistry sollte einen doppelten Namen ablehnen", () => {
  const pfad = datei({ brains: [eintrag(), eintrag({ wurzel: "/b/anders" })] });

  assert.throws(() => ladeRegistry(pfad), /Name „alpha“ kommt doppelt vor/);
});

test("ladeRegistry sollte einen Port außerhalb des Brain-Bereichs ablehnen", () => {
  const pfad = datei({ brains: [eintrag({ port: 80 })] });

  assert.throws(() => ladeRegistry(pfad), /port muss eine ganze Zahl von 1024 bis 65535 sein/);
});

test("ladeRegistry sollte einen Eintrag mit gruppe, port und autostart vollständig übernehmen", () => {
  const pfad = datei({ brains: [eintrag({ gruppe: "kunde-1", port: 40000, autostart: true })] });

  assert.deepEqual(ladeRegistry(pfad).brains, [
    { name: "alpha", wurzel: "/b/alpha", gruppe: "kunde-1", port: 40000, autostart: true },
  ]);
});
