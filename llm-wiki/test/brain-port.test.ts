// Brain-Port in der Registry (#396, Spec #393): Vergabe bei anlegen und einrichten, ./brain port, Anzeige in liste.
// Alle Tests setzen BRAIN_REGISTRY selbst und berühren die echte Registry des Rechners nie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fixtureBrain } from "./fixture-brain.ts";
import { brainCliEnv, neuesRepo } from "./hilfen.ts";
import { vergebePort } from "../src/registry.ts";

const LAUNCHER = fileURLToPath(new URL("../launcher/brain", import.meta.url));
const ENGINE = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");

const temp = (praefix: string) => mkdtempSync(join(tmpdir(), praefix));
const registryNeu = () => join(temp("brain-port-reg-"), "registry.json");
type Roh = { version?: number; brains: Record<string, unknown>[] } & Record<string, unknown>;
const lies = (datei: string) => JSON.parse(readFileSync(datei, "utf8")) as Roh;
const schreibeRegistry = (datei: string, inhalt: unknown) => writeFileSync(datei, JSON.stringify(inhalt));
const ports = (datei: string) => lies(datei).brains.map((b) => b.port);

function anlegenMit(registry: string, ordner: string, ...zusatz: string[]) {
  const ziel = join(temp("brain-port-ziel-"), ordner);
  const r = brainCliEnv(neuesRepo(), { BRAIN_REGISTRY: registry }, "anlegen", ziel, ...zusatz);
  return { ziel, ...r };
}

/** Ein Brain mit Launcher; wunsch setzt oberflaeche.port in der Brain-Konfiguration. */
function brainMitLauncher(wunsch?: number): string {
  const wurzel = fixtureBrain("brain-format-2-leer");
  copyFileSync(LAUNCHER, join(wurzel, "brain"));
  chmodSync(join(wurzel, "brain"), 0o755);
  if (wunsch !== undefined) {
    writeFileSync(join(wurzel, "brain-konfig.json"), JSON.stringify({ format: 2, oberflaeche: { port: wunsch } }));
  }
  return wurzel;
}

function einrichten(wurzel: string, registry: string, ...zusatz: string[]) {
  const umgebung: Record<string, string | undefined> = { ...process.env, BRAIN_REGISTRY: registry };
  delete umgebung.BRAIN_WURZEL;
  const r = spawnSync(join(wurzel, "brain"), ["einrichten", "--engine", ENGINE, ...zusatz], {
    cwd: wurzel,
    encoding: "utf8",
    env: umgebung,
  });
  return { code: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

const port = (registry: string, ...argumente: string[]) =>
  brainCliEnv(tmpdir(), { BRAIN_REGISTRY: registry }, "port", ...argumente);
const liste = (registry: string, ...argumente: string[]) =>
  brainCliEnv(tmpdir(), { BRAIN_REGISTRY: registry }, "liste", ...argumente);

// --- Vergabe (reine Funktion) ---

test("vergebePort: ohne Wunsch der niedrigste freie Port ab 39002 (39000 Portal, 39001 Beispiel-Instanz)", () => {
  assert.deepEqual(vergebePort([]), { port: 39002 });
  assert.deepEqual(vergebePort([{ port: 39002 }, { port: 39004 }, {}]), { port: 39003 });
});

test("vergebePort: ein freier Wunsch gilt, ein belegter oder reservierter Wunsch weicht mit Hinweis aus", () => {
  assert.deepEqual(vergebePort([{ port: 39002 }], 40000), { port: 40000 });
  assert.deepEqual(vergebePort([{ port: 40000 }], 40000), { port: 39002, abweichung: 40000 });
  assert.deepEqual(vergebePort([], 39001), { port: 39002, abweichung: 39001 });
});

// --- anlegen ---

test("anlegen vergibt automatisch freie Ports; zwei Brains bekommen nie denselben; die Ausgabe nennt ihn", () => {
  const registry = registryNeu();

  const a = anlegenMit(registry, "a");
  const b = anlegenMit(registry, "b");

  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  assert.deepEqual(ports(registry), [39002, 39003]);
  assert.equal((JSON.parse(a.stdout) as { registry: { port: number } }).registry.port, 39002);
  assert.equal((JSON.parse(b.stdout) as { registry: { port: number } }).registry.port, 39003);
});

test("anlegen --port setzt den Port; ungültige oder vergebene Ports werden abgelehnt, ohne etwas anzulegen", () => {
  const registry = registryNeu();
  assert.equal(anlegenMit(registry, "a", "--port", "41000").code, 0);
  assert.deepEqual(ports(registry), [41000]);

  for (const schlecht of ["80", "abc", "70000", "39000", "39001", "41000"]) {
    const r = anlegenMit(registry, "neu", "--port", schlecht);
    assert.equal(r.code, 1, `${schlecht}: ${r.stderr}`);
    assert.match(r.stderr, /Port/);
    assert.deepEqual(ports(registry), [41000]);
  }
});

// --- einrichten ---

test("einrichten: der Wunsch aus der Brain-Konfiguration gilt, wenn kein anderes Brain ihn trägt", () => {
  const registry = registryNeu();

  const r = einrichten(brainMitLauncher(40500), registry, "--name", "alpha");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(ports(registry), [40500]);
  assert.match(r.stdout, /Port 40500/);
});

test("einrichten: ein belegter Wunsch weicht auf den nächsten freien Port aus, mit Meldung", () => {
  const registry = registryNeu();
  assert.equal(einrichten(brainMitLauncher(40500), registry, "--name", "alpha").code, 0);

  const r = einrichten(brainMitLauncher(40500), registry, "--name", "beta");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(ports(registry), [40500, 39002]);
  assert.match(r.stdout, /Wunsch-Port 40500.*vergeben.*39002/s);
});

test("einrichten --port gilt vor dem Wunsch; vergebene und ungültige Ports werden abgelehnt", () => {
  const registry = registryNeu();
  assert.equal(einrichten(brainMitLauncher(40500), registry, "--name", "alpha", "--port", "41111").code, 0);
  assert.deepEqual(ports(registry), [41111]);

  const belegt = einrichten(brainMitLauncher(), registry, "--name", "beta", "--port", "41111");
  assert.equal(belegt.code, 1);
  assert.match(belegt.stderr, /41111.*alpha/s);
  const ungueltig = einrichten(brainMitLauncher(), registry, "--name", "beta", "--port", "12");
  assert.equal(ungueltig.code, 1);
  assert.deepEqual(ports(registry), [41111]);
});

test("einrichten vergibt einem schon eingetragenen Brain ohne Port nachträglich einen; ein vergebener bleibt stabil", () => {
  const registry = registryNeu();
  const wurzel = brainMitLauncher();
  schreibeRegistry(registry, { brains: [{ name: "alt", wurzel }] });

  assert.equal(einrichten(wurzel, registry).code, 0);
  assert.deepEqual(ports(registry), [39002]);
  assert.equal(einrichten(wurzel, registry).code, 0);
  assert.deepEqual(ports(registry), [39002]);
});

// --- ./brain port ---

test("port <name> <n> weist einen anderen Port zu", () => {
  const registry = registryNeu();
  anlegenMit(registry, "a");

  const r = port(registry, "a", "42000");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(ports(registry), [42000]);
  assert.match(r.stdout, /42000/);
});

test("port lehnt vergebene, ungültige und unbekannte Angaben ab und lässt die Registry unverändert", () => {
  const registry = registryNeu();
  anlegenMit(registry, "a");
  anlegenMit(registry, "b");
  const vorher = readFileSync(registry, "utf8");

  for (const argumente of [["a", "39003"], ["a", "22"], ["a", "x"], ["gibtsnicht", "42000"], ["a"]]) {
    const r = port(registry, ...argumente);
    assert.equal(r.code === 0, false, argumente.join(" "));
    assert.notEqual(r.stderr, "");
  }
  assert.equal(readFileSync(registry, "utf8"), vorher);
});

// --- liste ---

test("liste (auch --json) zeigt den Port aus der Registry; ein Brain ohne Port erscheint mit Hinweis, nichts wird geschrieben", () => {
  const registry = registryNeu();
  const a = fixtureBrain("brain-format-2-leer");
  const b = fixtureBrain("brain-format-2-leer");
  mkdirSync(join(registry, ".."), { recursive: true });
  schreibeRegistry(registry, {
    brains: [
      { name: "alpha", wurzel: a, port: 39002 },
      { name: "beta", wurzel: b },
    ],
  });
  const vorher = readFileSync(registry, "utf8");

  const text = liste(registry);
  const json = JSON.parse(liste(registry, "--json").stdout) as Record<string, unknown>[];

  const zeilen = text.stdout.trim().split("\n");
  assert.match(zeilen[0] as string, /^alpha\s+.*\s39002\s/);
  assert.match(zeilen[1] as string, /^beta\s+/);
  assert.match(zeilen[1] as string, /kein Brain-Port.*\.\/brain port beta/);
  assert.equal(json[0]?.port, 39002);
  assert.equal(json[1]?.port, undefined);
  assert.match(String(json[1]?.hinweis), /kein Brain-Port/);
  assert.equal(readFileSync(registry, "utf8"), vorher);
});

// --- Abwärtskompatibilität (ADR 0008) ---

test("Felder fremder Einträge und der obersten Ebene bleiben beim Schreiben erhalten (additiv)", () => {
  const registry = registryNeu();
  const a = fixtureBrain("brain-format-2-leer");
  schreibeRegistry(registry, {
    version: 1,
    zukunft: { x: 1 },
    brains: [{ name: "alpha", wurzel: a, gruppe: "g", port: 39002, autostart: true }],
  });

  assert.equal(anlegenMit(registry, "b").code, 0);
  assert.equal(port(registry, "alpha", "42001").code, 0);

  const roh = lies(registry);
  assert.deepEqual(roh.zukunft, { x: 1 });
  assert.deepEqual(roh.brains[0], { name: "alpha", wurzel: a, gruppe: "g", port: 42001, autostart: true });
  assert.equal(roh.brains[1]?.port, 39003);
});
