// Portal (#375, ADR 0007, ADR 0009): ./brain portal schreibt die Konfiguration des Portal-Dienstes aus der Registry;
// Brains außerhalb des Versionsfensters erscheinen mit Hinweis statt Oberfläche. Getestet über ./brain portal
// (Dienst-Konfiguration und Plan); die Seite und der Dienst selbst stehen in portal-dienst.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fixtureBrain } from "./fixture-brain.ts";
import { BRAIN_CLI } from "./hilfen.ts";

function portal(registry: string, ...argumente: string[]) {
  return portalMit({}, registry, ...argumente);
}

function portalMit(extra: Record<string, string>, registry: string, ...argumente: string[]) {
  const r = spawnSync(BRAIN_CLI, ["portal", ...argumente], {
    encoding: "utf8",
    env: { ...process.env, BRAIN_REGISTRY: registry, BRAIN_WURZEL: tmpdir(), ...extra },
  });
  return { code: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

function registryDatei(brains: unknown[]): string {
  const datei = join(mkdtempSync(join(tmpdir(), "brain-registry-")), "registry.json");
  writeFileSync(datei, JSON.stringify({ brains }));
  return datei;
}

function brainMit(konfiguration: Record<string, unknown>): string {
  const wurzel = fixtureBrain();
  writeFileSync(join(wurzel, "brain-konfig.json"), JSON.stringify(konfiguration));
  return wurzel;
}

function dienst(r: { stdout: string }) {
  const plan = JSON.parse(r.stdout);
  return { plan, konfig: JSON.parse(readFileSync(plan.datei, "utf8")) as { brains: Record<string, unknown>[] } };
}

test("portal schreibt die Dienst-Konfiguration: jedes lesbare Brain mit Port aus der Registry, Inhalt und Quartz-Konfiguration", () => {
  const a = brainMit({ format: 2, oberflaeche: { titel: "Kunde A", port: 40010 } });
  const b = brainMit({ format: 2 });
  const datei = registryDatei([
    { name: "kunde-a", wurzel: a, port: 39002 },
    { name: "schlicht", wurzel: b, port: 39003 },
  ]);

  const r = portal(datei);

  assert.equal(r.code, 0, r.stderr);
  const { plan, konfig } = dienst(r);
  assert.equal(plan.port, 39000);
  const kundeA = konfig.brains.find((x) => x.name === "kunde-a") as Record<string, string>;
  assert.equal(kundeA.titel, "Kunde A");
  assert.equal(kundeA.port, 39002 as unknown);
  assert.equal(kundeA.inhalt, join(a, "content"));
  const quartz = readFileSync(kundeA.konfiguration as string, "utf8");
  assert.match(quartz, /pageTitle: Kunde A/);
  assert.match(quartz, /baseUrl: localhost:39002/);
  assert.equal((konfig.brains.find((x) => x.name === "schlicht") as Record<string, string>).titel, "schlicht");
});

test("portal führt ein Brain außerhalb des Fensters mit Hinweis statt Oberfläche", () => {
  const neu = brainMit({ format: 99 });
  const ok = brainMit({ format: 2 });
  const datei = registryDatei([
    { name: "zu-neu", wurzel: neu, port: 39003 },
    { name: "gut", wurzel: ok, port: 39002 },
  ]);

  const { konfig } = dienst(portal(datei));

  const zuNeu = konfig.brains.find((x) => x.name === "zu-neu") as Record<string, unknown>;
  assert.match(String(zuNeu.hinweis), /Format 99/);
  assert.equal(zuNeu.port, undefined);
  assert.equal((konfig.brains.find((x) => x.name === "gut") as Record<string, unknown>).port, 39002);
});

test("portal nimmt ein Brain im alten Format (im Fenster) weiter als lesbar auf", () => {
  const alt = fixtureBrain();
  writeFileSync(join(alt, "brain-konfig.json"), '{"format": 1}');

  const { konfig } = dienst(portal(registryDatei([{ name: "alt", wurzel: alt, port: 39002 }])));

  assert.equal((konfig.brains.find((x) => x.name === "alt") as Record<string, unknown>).port, 39002);
});

test("portal schreibt die Startfrist je Brain in die Dienst-Konfiguration: Default 120 s, Override aus oberflaeche.startFristSekunden", () => {
  const gross = brainMit({ format: 2, oberflaeche: { startFristSekunden: 600 } });
  const schlicht = brainMit({ format: 2 });
  const datei = registryDatei([
    { name: "gross", wurzel: gross, port: 39002 },
    { name: "schlicht", wurzel: schlicht, port: 39003 },
  ]);

  const { konfig } = dienst(portal(datei));

  const start = (name: string) =>
    (konfig.brains.find((x) => x.name === name) as Record<string, unknown>).startFristSekunden;
  assert.equal(start("gross"), 600);
  assert.equal(start("schlicht"), 120, "ohne Angabe der Default");
  assert.equal(start("leitstand-sued"), 120, "die Beispiel-Instanz hat nur den Standard");
});

test("portal meldet eine ungültige Startfrist als Hinweis statt Oberfläche", () => {
  const kaputt = brainMit({ format: 2, oberflaeche: { startFristSekunden: 0 } });

  const { konfig } = dienst(portal(registryDatei([{ name: "b", wurzel: kaputt, port: 39003 }])));

  assert.match(
    String((konfig.brains.find((x) => x.name === "b") as Record<string, unknown>).hinweis),
    /oberflaeche\.startFristSekunden/,
  );
});

test("portal meldet ungültige Oberflächen-Konfiguration als Hinweis", () => {
  const kaputt = brainMit({ format: 2, oberflaeche: { port: "x" } });

  const { konfig } = dienst(portal(registryDatei([{ name: "b", wurzel: kaputt, port: 39003 }])));

  assert.match(
    String((konfig.brains.find((x) => x.name === "b") as Record<string, unknown>).hinweis),
    /oberflaeche\.port/,
  );
});

test("portal --env gibt Shell-Zuweisungen für das Startskript aus", () => {
  const r = portal(registryDatei([{ name: "x", wurzel: brainMit({ format: 2 }), port: 39002 }]), "--env");

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /^BRAIN_PORTAL_PORT=39000$/m);
  assert.match(r.stdout, /^BRAIN_PORTAL_DIR='.*\/\.brain\/portal'$/m);
  assert.match(r.stdout, /^BRAIN_PORTAL_DIENST='.*\/llm-wiki\/src\/dienst\/start\.ts'$/m);
});

test("portal ohne Registry-Datei führt nur die Beispiel-Instanz als feste Karte statt abzubrechen", () => {
  const fehlt = join(mkdtempSync(join(tmpdir(), "brain-registry-")), "registry.json");

  const r = portal(fehlt);

  assert.equal(r.code, 0, r.stderr);
  const { plan, konfig } = dienst(r);
  assert.equal(plan.brains, 0);
  assert.deepEqual(
    konfig.brains.map((b) => [b.name, b.port]),
    [["leitstand-sued", 39001]],
  );
});

test("portal nimmt Ports aus der Registry statt aus der Konfiguration und führt ein Brain ohne Brain-Port mit Hinweis", () => {
  const a = brainMit({ format: 2, oberflaeche: { titel: "Kunde A", port: 40010 } });
  const { konfig } = dienst(
    portal(
      registryDatei([
        { name: "kunde-a", wurzel: a, port: 39007 },
        { name: "ohne", wurzel: brainMit({ format: 2 }) },
      ]),
    ),
  );

  assert.equal((konfig.brains.find((x) => x.name === "kunde-a") as Record<string, unknown>).port, 39007);
  const ohne = konfig.brains.find((x) => x.name === "ohne") as Record<string, unknown>;
  assert.match(String(ohne.hinweis), /Kein Brain-Port/);
  assert.match(String(ohne.hinweis), /\.\/brain port ohne/);
});

test("portal --env liefert Plan-Kennung, veröffentlichte Ports einzeln und schreibgeschützte Mounts als Shell-Felder", () => {
  const wurzel = brainMit({ format: 2 });
  const r = portal(registryDatei([{ name: "x", wurzel, port: 39002 }]), "--env");

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /^BRAIN_PORTAL_PLAN='?[0-9a-f]{12}'?$/m);
  assert.match(r.stdout, /'--publish' '127\.0\.0\.1:39001:39001' '--publish' '127\.0\.0\.1:39002:39002'/);
  assert.ok(r.stdout.includes(`'--volume' '${wurzel}:${wurzel}:ro'`));
  assert.match(r.stdout, /^BRAIN_PORTAL_BELEGUNG=\('39001=leitstand-sued' '39002=x'\)$/m);
});

test("BRAIN_PORTAL_BEISPIELPORT lenkt den Port der Beispiel-Instanz um (Standard 39001) und wird geprüft", () => {
  const datei = registryDatei([{ name: "x", wurzel: brainMit({ format: 2 }), port: 39002 }]);

  const um = portalMit({ BRAIN_PORTAL_BEISPIELPORT: "41234" }, datei, "--env");
  assert.equal(um.code, 0, um.stderr);
  assert.match(um.stdout, /'--publish' '127\.0\.0\.1:39002:39002' '--publish' '127\.0\.0\.1:41234:41234'/);
  assert.doesNotMatch(um.stdout, /39001/);
  const { konfig } = dienst(portalMit({ BRAIN_PORTAL_BEISPIELPORT: "41234" }, datei));
  assert.deepEqual(
    konfig.brains.map((b) => [b.name, b.port]),
    [
      ["leitstand-sued", 41234],
      ["x", 39002],
    ],
  );

  for (const schlecht of ["abc", "80", "70000", "12x"]) {
    const r = portalMit({ BRAIN_PORTAL_BEISPIELPORT: schlecht }, datei);
    assert.equal(r.code, 2, schlecht);
    assert.match(r.stderr, /BRAIN_PORTAL_BEISPIELPORT/);
  }
  const kollision = portalMit({ BRAIN_PORTAL_BEISPIELPORT: "39002" }, datei);
  assert.equal(kollision.code, 2);
  assert.match(kollision.stderr, /schon der Brain-Port von x/);
});
