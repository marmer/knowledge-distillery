// Echte Adapter der Brain-Laufzeit (#399): der Prozessstarter mit einem Dummy-Skript statt Quartz (Start, Bereitschaft,
// Log, Stopp der ganzen Prozessgruppe, Absturz) und der Dateiwächter am Dateisystem. Nur Kindprozesse und temporäre
// Ordner, keine festen Ports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prozessStarter } from "../src/laufzeit/prozess.ts";
import { dateisystemWaechter } from "../src/laufzeit/dateisystem.ts";
import { erzeugeLaufzeit, type Laufzeit } from "../src/laufzeit/supervisor.ts";

const skript = (code: string): string => {
  const datei = join(mkdtempSync(join(tmpdir(), "brain-test-dummy-")), "dummy.mjs");
  writeFileSync(datei, code);
  return datei;
};

function laufzeitMit(code: string): Laufzeit {
  const datei = skript(code);
  return erzeugeLaufzeit({
    brains: [{ name: "x", inhalt: tmpdir(), konfiguration: "-" }],
    starter: prozessStarter({
      kommando: () => ({ programm: process.execPath, argumente: [datei] }),
      bereit: { art: "zeile", muster: /^bereit$/ },
      beendenFristMs: 500,
    }),
    waechter: { beobachte: () => () => {} },
  });
}

function warteAuf(laufzeit: Laufzeit, zustand: string): Promise<void> {
  const ist = () => laufzeit.momentaufnahme()[0]?.zustand === zustand;
  return new Promise((fertig, fehler) => {
    if (ist()) return fertig();
    const frist = setTimeout(() => fehler(new Error(`Zustand ${zustand} nicht erreicht`)), 10_000);
    const ab = laufzeit.beobachte(() => {
      if (!ist()) return;
      clearTimeout(frist);
      ab();
      fertig();
    });
  });
}

test("ein Dummy-Prozess wird gestartet, meldet Bereitschaft, schreibt ins Log und lässt sich stoppen", async () => {
  const laufzeit = laufzeitMit(`console.log("hallo"); console.log("bereit"); setInterval(() => {}, 1000);`);

  laufzeit.starte("x");
  await warteAuf(laufzeit, "laeuft");
  assert.deepEqual(laufzeit.log("x"), ["hallo", "bereit"]);

  laufzeit.stoppe("x");
  assert.equal(laufzeit.momentaufnahme()[0]?.zustand, "gestoppt");
});

test("Stopp beendet auch einen Prozess, der SIGTERM ignoriert (nach der Frist hart), und die Enkel der Gruppe", async () => {
  const laufzeit = laufzeitMit(`process.on("SIGTERM", () => {}); console.log("bereit"); setInterval(() => {}, 1000);`);
  laufzeit.starte("x");
  await warteAuf(laufzeit, "laeuft");

  laufzeit.stoppe("x");
  laufzeit.starte("x");
  await warteAuf(laufzeit, "laeuft");
  laufzeit.stoppe("x");
});

test("ein Prozess, der mit Code endet, lässt das Brain mit Ursache und Log abstürzen", async () => {
  const laufzeit = laufzeitMit(`console.error("Front-Matter ungültig"); process.exit(3);`);

  laufzeit.starte("x");
  await warteAuf(laufzeit, "abgestuerzt");

  assert.equal(laufzeit.momentaufnahme()[0]?.ursache, "Prozess beendet mit Code 3");
  assert.deepEqual(laufzeit.log("x"), ["Front-Matter ungültig"]);
});

test("ein nicht startbares Programm ist ein Absturz mit Ursache", async () => {
  const laufzeit = erzeugeLaufzeit({
    brains: [{ name: "x", inhalt: tmpdir(), konfiguration: "-" }],
    starter: prozessStarter({
      kommando: () => ({ programm: "/gibt/es/nicht", argumente: [] }),
      bereit: { art: "zeile", muster: /x/ },
    }),
    waechter: { beobachte: () => () => {} },
  });

  laufzeit.starte("x");
  await warteAuf(laufzeit, "abgestuerzt");

  assert.match(laufzeit.momentaufnahme()[0]?.ursache ?? "", /nicht startbar/);
});

test("der Dateiwächter meldet neue und geänderte Dateien unter dem Ordner und hört nach dem Ende auf", async () => {
  const ordner = mkdtempSync(join(tmpdir(), "brain-test-watch-"));
  mkdirSync(join(ordner, "unter"));
  const pfade: string[] = [];
  const ende = dateisystemWaechter.beobachte(ordner, (p) => pfade.push(p));

  writeFileSync(join(ordner, "unter", "seite.md"), "x");
  const frist = Date.now() + 5000;
  while (pfade.length === 0 && Date.now() < frist) await new Promise((r) => setTimeout(r, 50));
  ende();

  assert.ok(pfade.some((p) => p.endsWith("seite.md")));
  const anzahl = pfade.length;
  writeFileSync(join(ordner, "danach.md"), "x");
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(pfade.length, anzahl);
});

test("der Dateiwächter bleibt bei einem fehlenden Ordner still", () => {
  const ende = dateisystemWaechter.beobachte(join(tmpdir(), "gibt-es-nicht-brain-test"), () => {});

  assert.doesNotThrow(ende);
});
