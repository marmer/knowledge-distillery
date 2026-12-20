// Registry und Oberflächen-Start je Brain (#374, ADR 0007): Registry mit Name, Wurzel und optionaler Gruppe,
// Isolationsregel an genau einer Stelle (darfGemeinsam), Mischung von Engine-Standard und Brain-Konfiguration
// als reine Funktion, und ./brain ui <name> als Einstieg des Oberflächen-Starts.
// Erwartungen sind Literale aus dem Ticket, nicht aus der Implementierung berechnet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { mischeOberflaeche, quartzKonfiguration } from "../src/oberflaeche.ts";
import { darfGemeinsam, type Registry } from "../src/registry.ts";
import { fixtureBrain } from "./fixture-brain.ts";
import { BRAIN_CLI } from "./hilfen.ts";

const REGISTRY: Registry = {
  brains: [
    { name: "a", wurzel: "/b/a", gruppe: "kunde-1" },
    { name: "b", wurzel: "/b/b", gruppe: "kunde-1" },
    { name: "c", wurzel: "/b/c", gruppe: "kunde-2" },
    { name: "d", wurzel: "/b/d" },
    { name: "e", wurzel: "/b/e" },
  ],
};

test("darfGemeinsam: gleiche Gruppe ja; andere Gruppe, ohne Gruppe oder unbekannt nein", () => {
  assert.equal(darfGemeinsam(REGISTRY, "a", "b"), true);
  assert.equal(darfGemeinsam(REGISTRY, "a", "c"), false);
  assert.equal(darfGemeinsam(REGISTRY, "d", "e"), false, "ohne Gruppe bleibt isoliert");
  assert.equal(darfGemeinsam(REGISTRY, "a", "d"), false);
  assert.equal(darfGemeinsam(REGISTRY, "a", "gibt-es-nicht"), false);
  assert.equal(darfGemeinsam(REGISTRY, "a", "a"), true, "ein Brain mit sich selbst");
  assert.equal(darfGemeinsam(REGISTRY, "d", "d"), true);
});

const STANDARD = { titel: "Brain", port: 39080, wsPort: 3001, styling: {}, startFristSekunden: 120 };

test("mischeOberflaeche: ohne Brain-Angaben gilt der Standard", () => {
  assert.deepEqual(mischeOberflaeche(STANDARD, { format: 2 }), STANDARD);
});

test("mischeOberflaeche: Titel, Port und Styling des Brains überschreiben den Standard", () => {
  const r = mischeOberflaeche(STANDARD, {
    format: 2,
    oberflaeche: {
      titel: "Kunde A",
      port: 40000,
      styling: { theme: { colors: { lightMode: { secondary: "#123456" } } } },
    },
  });
  assert.equal(r.titel, "Kunde A");
  assert.equal(r.port, 40000);
  assert.equal(r.wsPort, 41000, "Websocket-Port folgt dem Port, damit parallele Brains nicht kollidieren");
  assert.deepEqual(r.styling, { theme: { colors: { lightMode: { secondary: "#123456" } } } });
});

test("mischeOberflaeche: ein ausdrücklicher wsPort gewinnt; ungültige Angaben werden mit Feldnamen abgelehnt", () => {
  assert.equal(mischeOberflaeche(STANDARD, { oberflaeche: { port: 40000, wsPort: 3002 } }).wsPort, 3002);
  assert.throws(() => mischeOberflaeche(STANDARD, { oberflaeche: { port: "x" } }), /oberflaeche\.port/);
  assert.throws(() => mischeOberflaeche(STANDARD, { oberflaeche: { port: 80 } }), /oberflaeche\.port/);
  assert.throws(() => mischeOberflaeche(STANDARD, { oberflaeche: { titel: "" } }), /oberflaeche\.titel/);
  assert.throws(() => mischeOberflaeche(STANDARD, { oberflaeche: [] }), /oberflaeche/);
});

test("mischeOberflaeche: Startfrist default 120 s, pro Brain über oberflaeche.startFristSekunden anhebbar", () => {
  assert.equal(mischeOberflaeche(STANDARD, { format: 2 }).startFristSekunden, 120);
  assert.equal(mischeOberflaeche(STANDARD, { oberflaeche: { startFristSekunden: 600 } }).startFristSekunden, 600);
  assert.throws(
    () => mischeOberflaeche(STANDARD, { oberflaeche: { startFristSekunden: 0 } }),
    /oberflaeche\.startFristSekunden/,
  );
  assert.throws(
    () => mischeOberflaeche(STANDARD, { oberflaeche: { startFristSekunden: 1.5 } }),
    /oberflaeche\.startFristSekunden/,
  );
  assert.throws(
    () => mischeOberflaeche(STANDARD, { oberflaeche: { startFristSekunden: "600" } }),
    /oberflaeche\.startFristSekunden/,
  );
  assert.throws(
    () => mischeOberflaeche(STANDARD, { oberflaeche: { startFristSekunden: 86401 } }),
    /oberflaeche\.startFristSekunden/,
  );
});

test("quartzKonfiguration: Titel, Adresse und Styling kommen in die Basis, der Rest bleibt", () => {
  const basis = "extends: default\nconfiguration:\n  pageTitle: Alt\n  locale: de-DE\n  baseUrl: localhost:1\n";
  const text = quartzKonfiguration(basis, {
    titel: "Kunde A",
    port: 40000,
    wsPort: 41000,
    styling: { theme: { fontOrigin: "local" } },
    startFristSekunden: 120,
  });
  assert.match(text, /pageTitle: Kunde A/);
  assert.match(text, /baseUrl: localhost:40000/);
  assert.match(text, /locale: de-DE/);
  assert.match(text, /extends: default/);
  assert.match(text, /fontOrigin: local/);
});

// --- ./brain ui <name> über den CLI ---

function ui(registry: string, ...argumente: string[]) {
  const r = spawnSync(BRAIN_CLI, ["ui", ...argumente], {
    encoding: "utf8",
    env: { ...process.env, BRAIN_REGISTRY: registry, BRAIN_WURZEL: tmpdir() },
  });
  return { code: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

function registryDatei(brains: unknown[]): string {
  const datei = join(mkdtempSync(join(tmpdir(), "brain-registry-")), "registry.json");
  writeFileSync(datei, JSON.stringify({ brains }));
  return datei;
}

function brainMit(oberflaeche: unknown): string {
  const wurzel = fixtureBrain();
  writeFileSync(join(wurzel, "brain-konfig.json"), JSON.stringify({ format: 2, oberflaeche }));
  return wurzel;
}

test("ui mit unbekanntem Namen → klare Meldung mit den bekannten Brains, Exit-Code ungleich 0", () => {
  const datei = registryDatei([{ name: "alpha", wurzel: fixtureBrain() }]);

  const r = ui(datei, "gibt-es-nicht");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Unbekanntes Brain: gibt-es-nicht/);
  assert.match(r.stderr, /alpha/);
});

test("ui ohne Registry-Datei → Hinweis, wo sie erwartet wird", () => {
  const r = ui(join(tmpdir(), "gibt-es-nicht", "registry.json"), "alpha");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Registry/);
  assert.match(r.stderr, /registry\.json/);
});

test("ui ohne Namen → Aufruf-Hinweis", () => {
  const r = ui(registryDatei([]));

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Aufruf: .*ui <name>/);
});

test("zwei Brains starten mit unterschiedlichen Ports und Titeln, je Brain eigene Konfiguration", () => {
  const a = brainMit({ titel: "Kunde A", port: 40010 });
  const b = brainMit({ titel: "Kunde B", port: 40020 });
  const datei = registryDatei([
    { name: "kunde-a", wurzel: a },
    { name: "kunde-b", wurzel: b },
  ]);

  const pa = JSON.parse(ui(datei, "kunde-a").stdout);
  const pb = JSON.parse(ui(datei, "kunde-b").stdout);

  assert.equal(pa.titel, "Kunde A");
  assert.equal(pb.titel, "Kunde B");
  assert.equal(pa.port, 40010);
  assert.equal(pb.port, 40020);
  assert.notEqual(pa.wsPort, pb.wsPort);
  assert.notEqual(pa.projekt, pb.projekt, "eigenes Compose-Projekt je Brain, damit beide parallel laufen");
  assert.equal(pa.inhalt, join(a, "content"));
  assert.match(readFileSync(pa.konfiguration, "utf8"), /pageTitle: Kunde A/);
  assert.match(readFileSync(pb.konfiguration, "utf8"), /pageTitle: Kunde B/);
});

test("ui ohne Angaben im Brain → Engine-Standard mit dem Namen als Titel", () => {
  const datei = registryDatei([{ name: "schlicht", wurzel: fixtureBrain() }]);

  const p = JSON.parse(ui(datei, "schlicht").stdout);

  assert.equal(p.titel, "schlicht");
  assert.equal(p.port, 39080);
  assert.equal(p.wsPort, 3001);
});

test("ui --env gibt Shell-Zuweisungen für das Startskript aus", () => {
  const wurzel = brainMit({ titel: "Kunde A", port: 40010 });
  const datei = registryDatei([{ name: "kunde-a", wurzel }]);

  const r = ui(datei, "kunde-a", "--env");

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /^BRAIN_UI_PORT=40010$/m);
  assert.match(r.stdout, /^BRAIN_UI_WS_PORT=41010$/m);
  assert.match(r.stdout, /^BRAIN_UI_PROJEKT=brain-ui-kunde-a$/m);
  assert.match(r.stdout, new RegExp(`^BRAIN_UI_CONTENT='${wurzel}/content'$`, "m"));
});

test("ui lehnt ein Brain ab, das die Engine nicht lesen kann (Format außerhalb des Fensters)", () => {
  const wurzel = fixtureBrain();
  writeFileSync(join(wurzel, "brain-konfig.json"), '{"format": 99}');
  const datei = registryDatei([{ name: "neu", wurzel }]);

  const r = ui(datei, "neu");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Format 99/);
});

test("ui lehnt ungültige Registry-Einträge ab: doppelter Name, relative Wurzel, ungültiger Name", () => {
  const w = fixtureBrain();
  assert.match(
    ui(
      registryDatei([
        { name: "x", wurzel: w },
        { name: "x", wurzel: w },
      ]),
      "x",
    ).stderr,
    /doppelt/,
  );
  assert.match(ui(registryDatei([{ name: "x", wurzel: "relativ" }]), "x").stderr, /absolut/);
  assert.match(ui(registryDatei([{ name: "Gross Name", wurzel: w }]), "x").stderr, /Name/);
});

test("ui lehnt ein Brain mit ungültiger Oberflächenangabe mit Feldnamen ab", () => {
  const wurzel = fixtureBrain();
  writeFileSync(join(wurzel, "brain-konfig.json"), '{"format": 2, "oberflaeche": {"port": "viel"}}');
  const datei = registryDatei([{ name: "neu", wurzel }]);

  const r = ui(datei, "neu");

  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /Brain neu: .*port/);
});
