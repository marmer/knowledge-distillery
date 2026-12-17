// Ablage der Registry im Nutzerverzeichnis (ADR 0008): Standardort nach XDG, Übernahme der alten Engine-Registry
// beim ersten Schreiben, Format-Version mit Abwärtskompatibilität. Alle Tests setzen die Umgebung selbst und
// lassen die echte Registry des Rechners unberührt.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import {
  altPfad,
  istStandard,
  ladeRegistry,
  ladeRegistryOderLeer,
  namenAus,
  registryPfad,
  registriere,
  standardPfad,
} from "../src/registry.ts";

const temp = (praefix: string) => mkdtempSync(join(tmpdir(), praefix));
const brain = (name: string) => {
  const wurzel = temp(`brain-${name}-`);
  writeFileSync(join(wurzel, "brain-konfig.json"), JSON.stringify({ format: 2 }));
  return wurzel;
};

const gesichert: Record<string, string | undefined> = {};
function setze(schluessel: string, wert: string | undefined) {
  if (!(schluessel in gesichert)) gesichert[schluessel] = process.env[schluessel];
  if (wert === undefined) delete process.env[schluessel];
  else process.env[schluessel] = wert;
}
afterEach(() => {
  for (const [k, v] of Object.entries(gesichert)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
    delete gesichert[k];
  }
});

test("Standardort folgt XDG_CONFIG_HOME, sonst ~/.config", () => {
  setze("XDG_CONFIG_HOME", "/tmp/xdg-test");
  assert.equal(standardPfad(), "/tmp/xdg-test/brain-engine/registry.json");
  setze("XDG_CONFIG_HOME", undefined);
  assert.equal(standardPfad(), join(homedir(), ".config", "brain-engine", "registry.json"));
});

test("BRAIN_REGISTRY nennt einen anderen Ort und schaltet die Übernahme ab", () => {
  setze("BRAIN_REGISTRY", "/tmp/anders.json");
  assert.equal(registryPfad(), "/tmp/anders.json");
  assert.equal(istStandard(), false);
});

test("der Launcher kennzeichnet den Standardort: Übernahme auch bei gesetztem BRAIN_REGISTRY", () => {
  setze("BRAIN_REGISTRY", "/home/nutzer/.config/brain-engine/registry.json");
  setze("BRAIN_REGISTRY_STANDARD", "ja");
  assert.equal(istStandard(), true);
});

test("eine Registry ohne version gilt als Version 1 und wird gelesen", () => {
  const datei = join(temp("reg-alt-"), "registry.json");
  writeFileSync(datei, JSON.stringify({ brains: [{ name: "alpha", wurzel: "/tmp/alpha" }] }));
  assert.deepEqual(ladeRegistry(datei).brains, [{ name: "alpha", wurzel: "/tmp/alpha" }]);
});

test("zusätzliche Felder einer gleichen Version stören ältere Engines nicht (additiv)", () => {
  const datei = join(temp("reg-zusatz-"), "registry.json");
  writeFileSync(
    datei,
    JSON.stringify({ version: 1, zukunft: { irgendwas: true }, brains: [{ name: "alpha", wurzel: "/tmp/alpha" }] }),
  );
  assert.equal(ladeRegistry(datei).brains.length, 1);
});

test("eine höhere Format-Version wird abgelehnt und die Datei bleibt unverändert", () => {
  const datei = join(temp("reg-neu-"), "registry.json");
  const inhalt = JSON.stringify({ version: 2, brains: [] });
  writeFileSync(datei, inhalt);
  assert.throws(() => ladeRegistry(datei), /Format-Version 2/);
  assert.equal(readFileSync(datei, "utf8"), inhalt);
});

test("eine ungültige version wird abgelehnt", () => {
  const datei = join(temp("reg-kaputt-"), "registry.json");
  writeFileSync(datei, JSON.stringify({ version: "eins", brains: [] }));
  assert.throws(() => ladeRegistry(datei), /keine gültige Versionsnummer/);
});

test("Übernahme: Einträge der alten Registry landen in der Nutzer-Registry, die alte bleibt unberührt", () => {
  const xdg = temp("xdg-");
  setze("XDG_CONFIG_HOME", xdg);
  setze("BRAIN_REGISTRY", undefined);
  setze("BRAIN_REGISTRY_STANDARD", undefined);
  const alt = join(temp("alt-"), "registry.json");
  const altWurzel = brain("alt");
  const altInhalt = JSON.stringify({ brains: [{ name: "alt-brain", wurzel: altWurzel }] }, null, 2) + "\n";
  writeFileSync(alt, altInhalt);

  const neu = brain("neu");
  const r = registriere(neu, undefined, false, alt);
  assert.equal(r.status, "neu");
  assert.equal(r.uebernommen, alt);
  assert.equal(r.datei, join(xdg, "brain-engine", "registry.json"));
  assert.equal(readFileSync(alt, "utf8"), altInhalt, "die alte Registry bleibt unverändert");

  const nutzer = ladeRegistryOderLeer(r.datei);
  assert.ok(
    nutzer.brains.some((b) => b.name === "alt-brain"),
    "Altbestand übernommen",
  );
  assert.ok(
    nutzer.brains.some((b) => b.wurzel === neu),
    "neues Brain eingetragen",
  );
  assert.equal(JSON.parse(readFileSync(r.datei, "utf8")).version, 1);
});

test("Übernahme auch für ein Brain, das schon in der alten Registry steht: Datei wird trotzdem geschrieben", () => {
  const xdg = temp("xdg-");
  setze("XDG_CONFIG_HOME", xdg);
  setze("BRAIN_REGISTRY", undefined);
  setze("BRAIN_REGISTRY_STANDARD", undefined);
  const wurzel = brain("schon-da");
  const alt = join(temp("alt-"), "registry.json");
  writeFileSync(alt, JSON.stringify({ brains: [{ name: "schon-da", wurzel }] }));

  const r = registriere(wurzel, undefined, false, alt);
  assert.equal(r.status, "vorhanden");
  assert.equal(r.uebernommen, alt);
  assert.ok(existsSync(r.datei), "ohne diese Datei sähe das Portal das Brain nicht");
  assert.equal(ladeRegistryOderLeer(r.datei).brains[0]?.name, "schon-da");
});

test("ohne Standardort (BRAIN_REGISTRY) findet keine Übernahme statt", () => {
  const xdg = temp("xdg-");
  setze("XDG_CONFIG_HOME", xdg);
  setze("BRAIN_REGISTRY", join(temp("eigen-"), "registry.json"));
  const alt = join(temp("alt-"), "registry.json");
  writeFileSync(alt, JSON.stringify({ brains: [{ name: "alt-brain", wurzel: brain("x") }] }));
  const r = registriere(brain("neu"), undefined, false, alt);
  assert.equal(r.uebernommen, undefined);
  assert.equal(ladeRegistryOderLeer(r.datei).brains.length, 1);
});

test("Prüfen ohne Schreiben: nurPruefen ändert nichts, auch bei Übernahme", () => {
  const xdg = temp("xdg-");
  setze("XDG_CONFIG_HOME", xdg);
  setze("BRAIN_REGISTRY", undefined);
  setze("BRAIN_REGISTRY_STANDARD", undefined);
  const alt = join(temp("alt-"), "registry.json");
  writeFileSync(alt, JSON.stringify({ brains: [] }));
  registriere(brain("pruef"), undefined, true, alt);
  assert.equal(existsSync(join(xdg, "brain-engine", "registry.json")), false);
});

test("registriere sollte bei einer kaputten alten Registry abbrechen, ohne die Nutzer-Registry anzulegen", () => {
  const xdg = temp("xdg-");
  setze("XDG_CONFIG_HOME", xdg);
  setze("BRAIN_REGISTRY", undefined);
  setze("BRAIN_REGISTRY_STANDARD", undefined);
  const alt = join(temp("alt-"), "registry.json");
  writeFileSync(alt, "{ kaputt");
  const neu = brain("neu");

  assert.throws(() => registriere(neu, undefined, false, alt), /kein gültiges JSON/);

  assert.equal(existsSync(join(xdg, "brain-engine", "registry.json")), false);
  assert.equal(readFileSync(alt, "utf8"), "{ kaputt");
});

test("registriere sollte bei einem anderen Port als dem schon vergebenen abbrechen und die Registry unverändert lassen", () => {
  const registry = join(temp("reg-port-"), "registry.json");
  setze("BRAIN_REGISTRY", registry);
  const alt = join(temp("alt-"), "registry.json");
  const wurzel = brain("port");
  registriere(wurzel, undefined, false, alt, 40000);
  const vorher = readFileSync(registry, "utf8");

  assert.throws(() => registriere(wurzel, undefined, false, alt, 40001), /hat schon den Brain-Port 40000/);

  assert.equal(readFileSync(registry, "utf8"), vorher);
});

test("registriere sollte einen Port als Text in der Registry als ungültig abweisen, bevor der Port-Vergleich greift", () => {
  const registry = join(temp("reg-port-text-"), "registry.json");
  setze("BRAIN_REGISTRY", registry);
  const alt = join(temp("alt-"), "registry.json");
  const wurzel = brain("port");
  registriere(wurzel, undefined, false, alt, 40000);
  const daten = JSON.parse(readFileSync(registry, "utf8")) as { brains: { port?: unknown }[] };
  daten.brains[0].port = "40000";
  writeFileSync(registry, JSON.stringify(daten));

  assert.throws(
    () => registriere(wurzel, undefined, false, alt, 40001),
    /port muss eine ganze Zahl von 1024 bis 65535 sein/,
  );
});

test("fehlende Registry ist leer; altPfad zeigt in den Engine-Klon", () => {
  setze("BRAIN_REGISTRY", join(temp("leer-"), "nicht-da.json"));
  assert.deepEqual(ladeRegistryOderLeer().brains, []);
  assert.ok(altPfad().endsWith(join(".brain", "registry.json")));
});

test("namenAus sollte Striche am Rand entfernen und Folgen von Sonderzeichen zu einem Strich machen", () => {
  assert.equal(namenAus("--Wärme & Öl!!--"), "waerme-oel");
  assert.equal(namenAus("a---b"), "a-b");
  assert.equal(namenAus("!!!"), "");
});
