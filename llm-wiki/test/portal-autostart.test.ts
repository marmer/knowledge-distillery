// Autostart im Portal (#403): Brains mit gesetztem Schalter starten beim Portalstart, die übrigen nicht; der Schalter
// im Portal setzt und löscht autostart in der Registry (Zugriffsschutz wie bei Start und Stopp); der Container-Plan
// hängt nur den Registry-Ordner schreibbar ein. Registry und Brains sind synthetisch in temporären Ordnern.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { autostartStand, registryAutostart, starteAutostart } from "../src/dienst/autostart.ts";
import { type Anfrage, erzeugeHandler } from "../src/dienst/handler.ts";
import type { Karte } from "../src/dienst/seite.ts";
import { portalSeite } from "../src/dienst/seite.ts";
import { erzeugeZugriffsschutz, TOKEN_KOPF } from "../src/dienst/zugriffsschutz.ts";
import { erzeugeLaufzeit, type Prozessstarter } from "../src/laufzeit/supervisor.ts";
import { beispielKarte, containerPlan } from "../src/portal.ts";

const PORT = 39000;
const registryMit = (brains: object[]) => {
  const datei = join(mkdtempSync(join(tmpdir(), "portal-auto-")), "registry.json");
  writeFileSync(datei, JSON.stringify({ version: 1, brains }, null, 2));
  return datei;
};
const brain = (name: string, port: number, mehr: object = {}) => ({ name, wurzel: `/b/${name}`, port, ...mehr });

function laufzeitMit(namen: string[]) {
  const gestartet: string[] = [];
  const starter: Prozessstarter = {
    starte(b) {
      gestartet.push(b.name);
      return { beende() {} };
    },
  };
  const laufzeit = erzeugeLaufzeit({
    brains: namen.map((name) => ({ name, inhalt: `/b/${name}`, konfiguration: "-" })),
    starter,
    waechter: { beobachte: () => () => {} },
  });
  return { laufzeit, gestartet };
}

test("Portalstart startet genau die Brains mit autostart, die übrigen bleiben gestoppt", () => {
  const registry = registryMit([
    brain("alpha", 39002, { autostart: true }),
    brain("beta", 39003),
    brain("gamma", 39004, { autostart: false }),
    brain("delta", 39005, { autostart: true }),
  ]);
  const { laufzeit, gestartet } = laufzeitMit(["alpha", "beta", "gamma"]); // delta ist nicht lesbar (Hinweis-Karte)
  const namen = starteAutostart(laufzeit, autostartStand(registry), ["alpha", "beta", "gamma"]);
  assert.deepEqual(namen, ["alpha"]);
  assert.deepEqual(gestartet, ["alpha"]);
  assert.deepEqual(
    laufzeit.momentaufnahme().map((e) => [e.name, e.zustand === "gestoppt"]),
    [
      ["alpha", false],
      ["beta", true],
      ["gamma", true],
    ],
  );
});

test("unlesbare Registry: keine Autostarts und kein Abbruch, die Meldung geht an den Aufrufer", () => {
  const datei = join(mkdtempSync(join(tmpdir(), "portal-auto-")), "registry.json");
  writeFileSync(datei, "{kaputt");
  const meldungen: string[] = [];
  assert.equal(autostartStand(datei, (m) => meldungen.push(m)).size, 0);
  assert.match(meldungen[0] ?? "", /Registry nicht lesbar/);
});

const karten: Karte[] = [
  beispielKarte("/engine/beispiele/leitstand-sued"),
  { name: "alpha", titel: "Alpha", port: 39002 },
];

function handlerMit(registry: string) {
  const { laufzeit } = laufzeitMit(["leitstand-sued", "alpha"]);
  return erzeugeHandler({
    karten,
    laufzeit,
    schutz: erzeugeZugriffsschutz(PORT, "geheim"),
    autostart: registryAutostart(registry),
  });
}
const eigen = { host: `localhost:${PORT}`, origin: `http://localhost:${PORT}`, [TOKEN_KOPF]: "geheim" };
const post = (pfad: string, kopf: Record<string, string | undefined> = eigen): Anfrage => ({
  methode: "POST",
  pfad,
  kopf,
});
const eintraege = (registry: string) => JSON.parse(readFileSync(registry, "utf8")).brains;

test("Schalter im Portal setzt und löscht autostart in der Registry und lässt fremde Felder stehen", () => {
  const registry = registryMit([brain("alpha", 39002, { fremd: { a: 1 } })]);
  const behandle = handlerMit(registry);
  const an = behandle(post("/api/brains/alpha/autostart/an"));
  assert.equal(an.status, 200);
  assert.deepEqual(eintraege(registry), [brain("alpha", 39002, { fremd: { a: 1 }, autostart: true })]);
  const aus = behandle(post("/api/brains/alpha/autostart/aus"));
  assert.equal(aus.status, 200);
  assert.equal("text" in aus && JSON.parse(aus.text).autostart, false);
  assert.deepEqual(eintraege(registry), [brain("alpha", 39002, { fremd: { a: 1 } })]);
});

test("Schalter verlangt Token und eigenen Origin; Beispiel-Instanz und unbekannte Brains haben keinen", () => {
  const registry = registryMit([brain("alpha", 39002)]);
  const behandle = handlerMit(registry);
  const vorher = readFileSync(registry, "utf8");
  assert.equal(behandle(post("/api/brains/alpha/autostart/an", { ...eigen, [TOKEN_KOPF]: "falsch" })).status, 401);
  assert.equal(
    behandle(post("/api/brains/alpha/autostart/an", { ...eigen, origin: "http://boese.example" })).status,
    403,
  );
  assert.equal(behandle(post("/api/brains/leitstand-sued/autostart/an")).status, 404);
  assert.equal(behandle(post("/api/brains/nix/autostart/an")).status, 404);
  assert.equal(behandle({ methode: "GET", pfad: "/api/brains/alpha/autostart/an", kopf: eigen }).status, 404);
  assert.equal(readFileSync(registry, "utf8"), vorher, "abgewiesene Aufrufe schreiben nie");
});

test("Seite zeigt den Schalter nur für Brains mit Registry-Eintrag, mit dem gesetzten Stand", () => {
  const seite = portalSeite(karten, [], "t", {}, { alpha: true });
  assert.match(seite, /<input type="checkbox" class="autostart" data-name="alpha" checked>/);
  assert.equal(seite.includes('data-name="leitstand-sued" checked'), false);
  assert.equal(/class="autostart" data-name="leitstand-sued"/.test(seite), false);
  const aus = portalSeite(karten, [], "t", {}, { alpha: false });
  assert.match(aus, /class="autostart" data-name="alpha">/);
});

const planKarten = [
  beispielKarte("/engine/beispiele/leitstand-sued"),
  { name: "alpha", titel: "Alpha", port: 39002, wurzel: "/b/alpha" },
];

test("Container-Plan: Registry-Ordner schreibbar, BRAIN_REGISTRY gesetzt, Änderung ändert die Kennung", () => {
  const ohne = containerPlan(planKarten, "/o", 39000, "/engine/llm-wiki");
  assert.deepEqual(ohne.schreibbar, []);
  const mit = containerPlan(planKarten, "/o", 39000, "/engine/llm-wiki", "/home/x/.config/brain-engine/registry.json");
  assert.deepEqual(mit.schreibbar, ["/home/x/.config/brain-engine"]);
  assert.equal(mit.umgebung.BRAIN_REGISTRY, "/home/x/.config/brain-engine/registry.json");
  assert.notEqual(mit.kennung, ohne.kennung);
});

test("die Startseite zeigt den Schalter-Stand je Brain mit Registry-Eintrag, nicht für die Beispiel-Instanz", () => {
  const registry = registryMit([brain("alpha", 39002, { autostart: true })]);
  const behandle = handlerMit(registry);

  const antwort = behandle({ methode: "GET", pfad: "/", kopf: { host: `localhost:${PORT}` } });

  assert.equal(antwort.status, 200);
  const html = "text" in antwort ? antwort.text : "";
  assert.match(html, /<input type="checkbox" class="autostart" data-name="alpha" checked>/);
  assert.doesNotMatch(html, /class="autostart" data-name="leitstand-sued"/);
});

test("der Autostart-Schalter mit fehlerhaft kodiertem Brain-Namen gibt 400 und schreibt nichts", () => {
  const registry = registryMit([brain("alpha", 39002)]);
  const behandle = handlerMit(registry);
  const vorher = readFileSync(registry, "utf8");

  const antwort = behandle(post("/api/brains/%E0%A4%A/autostart/an"));

  assert.equal(antwort.status, 400);
  assert.equal("text" in antwort ? antwort.text : "", "Ungültiger Brain-Name.");
  assert.equal(readFileSync(registry, "utf8"), vorher);
});

test("ist die Registry nicht beschreibbar, gibt der Schalter 500 mit dem Grund und ändert den Stand nicht", () => {
  const { laufzeit } = laufzeitMit(["alpha"]);
  const behandle = erzeugeHandler({
    karten: [{ name: "alpha", titel: "Alpha", port: 39002 }],
    laufzeit,
    schutz: erzeugeZugriffsschutz(PORT, "geheim"),
    autostart: {
      gesetzt: () => false,
      setze() {
        throw new Error("schreibgeschuetzt");
      },
    },
  });

  const antwort = behandle(post("/api/brains/alpha/autostart/an"));

  assert.equal(antwort.status, 500);
  assert.equal("text" in antwort ? antwort.text : "", "Registry nicht beschreibbar: schreibgeschuetzt");
});
