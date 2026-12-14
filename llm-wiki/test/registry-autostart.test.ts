// Registry-Feld autostart (#403, ADR 0008/0009): additiv, optional, vom Schalter im Portal gesetzt und gelöscht;
// fremde Felder bleiben, Leser schreiben nie. Tests nutzen eine eigene Registry-Datei in einem temporären Ordner.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ladeRegistry, setzeAutostart } from "../src/registry.ts";

const datei = (inhalt: unknown) => {
  const pfad = join(mkdtempSync(join(tmpdir(), "reg-auto-")), "registry.json");
  writeFileSync(pfad, JSON.stringify(inhalt, null, 2));
  return pfad;
};
const eintrag = (name: string, mehr: object = {}) => ({ name, wurzel: `/b/${name}`, port: 39002, ...mehr });

test("ladeRegistry liest autostart; fehlt es, bleibt es ungesetzt", () => {
  const pfad = datei({ brains: [eintrag("alpha", { autostart: true }), { ...eintrag("beta"), port: 39003 }] });
  const { brains } = ladeRegistry(pfad);
  assert.equal(brains[0]?.autostart, true);
  assert.equal("autostart" in (brains[1] ?? {}), false);
});

test("ladeRegistry lehnt ein autostart ab, das kein Wahrheitswert ist", () => {
  const pfad = datei({ brains: [eintrag("alpha", { autostart: "ja" })] });
  assert.throws(() => ladeRegistry(pfad), /autostart muss true oder false sein/);
});

test("setzeAutostart setzt true, löscht das Feld bei aus und lässt fremde Felder und Einträge unberührt", () => {
  const pfad = datei({
    version: 1,
    zukunft: { x: 1 },
    brains: [eintrag("alpha", { gruppe: "g", fremd: [1, 2] }), { ...eintrag("beta"), port: 39003 }],
  });
  setzeAutostart("alpha", true, pfad);
  let roh = JSON.parse(readFileSync(pfad, "utf8"));
  assert.deepEqual(roh.brains[0], eintrag("alpha", { gruppe: "g", fremd: [1, 2], autostart: true }));
  assert.deepEqual(roh.zukunft, { x: 1 });
  assert.equal("autostart" in roh.brains[1], false);
  setzeAutostart("alpha", false, pfad);
  roh = JSON.parse(readFileSync(pfad, "utf8"));
  assert.deepEqual(roh.brains[0], eintrag("alpha", { gruppe: "g", fremd: [1, 2] }));
  assert.equal(roh.version, 1);
});

test("setzeAutostart schreibt nichts, wenn der Zustand schon erreicht ist; unbekannter Name bricht ab", () => {
  const pfad = datei({ brains: [eintrag("alpha")] });
  const vorher = statSync(pfad).mtimeMs;
  const text = readFileSync(pfad, "utf8");
  setzeAutostart("alpha", false, pfad);
  assert.equal(readFileSync(pfad, "utf8"), text);
  assert.equal(statSync(pfad).mtimeMs, vorher);
  assert.throws(() => setzeAutostart("nix", true, pfad), /Kein Brain „nix“/);
  assert.equal(readFileSync(pfad, "utf8"), text);
});

test("ladeRegistry schreibt nie (Leser): Datei bleibt byteweise gleich", () => {
  const pfad = datei({ brains: [eintrag("alpha", { autostart: true, neu: 1 })] });
  const text = readFileSync(pfad, "utf8");
  ladeRegistry(pfad);
  assert.equal(readFileSync(pfad, "utf8"), text);
});
