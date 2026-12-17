// Echte Adapter der Brain-Laufzeit (#399): der Prozessstarter mit einem Dummy-Skript statt Quartz (Start, Bereitschaft,
// Log, Stopp der ganzen Prozessgruppe, Absturz) und der Dateiwächter am Dateisystem. Nur Kindprozesse und temporäre
// Ordner, keine festen Ports.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prozessStarter } from "../src/laufzeit/prozess.ts";
import { dateisystemWaechter } from "../src/laufzeit/dateisystem.ts";
import { erzeugeLaufzeit, type Laufzeit } from "../src/laufzeit/supervisor.ts";
import { freierPort } from "./hilfen.ts";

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

function lebt(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (fehler) {
    if ((fehler as NodeJS.ErrnoException).code === "ESRCH") return false;
    throw fehler;
  }
}

async function warteBisTot(pid: number, fristMs: number): Promise<boolean> {
  const frist = Date.now() + fristMs;
  while (lebt(pid) && Date.now() < frist) await new Promise((r) => setTimeout(r, 50));
  return !lebt(pid);
}

test("laufzeit sollte beim Stopp auch einen Prozess beenden, der SIGTERM ignoriert", async () => {
  const laufzeit = laufzeitMit(
    `console.log("pid " + process.pid); process.on("SIGTERM", () => {}); console.log("bereit"); setInterval(() => {}, 1000);`,
  );

  laufzeit.starte("x");
  await warteAuf(laufzeit, "laeuft");
  const pid = Number(
    laufzeit
      .log("x")
      .find((zeile) => zeile.startsWith("pid "))
      ?.slice("pid ".length),
  );

  laufzeit.stoppe("x");

  assert.equal(await warteBisTot(pid, 5000), true);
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

async function httpLaufzeit(code: string, t: TestContext): Promise<Laufzeit> {
  const datei = skript(code);
  const laufzeit = erzeugeLaufzeit({
    brains: [{ name: "x", inhalt: tmpdir(), konfiguration: "-" }],
    starter: prozessStarter({
      kommando: (_brain, anschluss) => ({
        programm: process.execPath,
        argumente: [datei, String(anschluss.port)],
      }),
      bereit: { art: "http", pfad: "/" },
      beendenFristMs: 500,
    }),
    waechter: { beobachte: () => () => {} },
    ersterAnschluss: await freierPort(),
  });
  t.after(() => laufzeit.stoppeAlle());
  return laufzeit;
}

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

test("prozess sollte bei HTTP-Bereitschaft laufen, sobald die Seite antwortet", async (t) => {
  const laufzeit = await httpLaufzeit(
    `import { createServer } from "node:http"; createServer((_q, r) => r.end("ok")).listen(Number(process.argv[2]), "127.0.0.1");`,
    t,
  );

  laufzeit.starte("x");
  await warteAuf(laufzeit, "laeuft");

  assert.equal(laufzeit.momentaufnahme()[0]?.zustand, "laeuft");
  laufzeit.stoppe("x");
});

test("prozess sollte eine Seite mit Fehlerstatus nicht als bereit melden", async (t) => {
  const laufzeit = await httpLaufzeit(
    `import { createServer } from "node:http"; createServer((_q, r) => { r.statusCode = 503; r.end("nein"); }).listen(Number(process.argv[2]), "127.0.0.1");`,
    t,
  );

  laufzeit.starte("x");
  await pause(1200);

  assert.equal(laufzeit.momentaufnahme()[0]?.zustand, "startet");
  laufzeit.stoppe("x");
});

test("prozess sollte eine Seite, die nicht antwortet, nicht als bereit melden und sich beim Stopp lösen", async (t) => {
  const laufzeit = await httpLaufzeit(
    `import { createServer } from "node:http"; createServer(() => {}).listen(Number(process.argv[2]), "127.0.0.1");`,
    t,
  );

  laufzeit.starte("x");
  await pause(1500);

  assert.equal(laufzeit.momentaufnahme()[0]?.zustand, "startet");
  laufzeit.stoppe("x");
  assert.equal(laufzeit.momentaufnahme()[0]?.zustand, "gestoppt");
});
