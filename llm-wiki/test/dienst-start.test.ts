// Einstieg des Portal-Dienstes (dienst/start.ts) als Kindprozess: Umgebung und Konfiguration prüfen, Portal und
// Brain-Ports binden, Brains ohne Oberfläche als Hinweis zeigen, ein Brain nur bei echtem Seitenaufruf starten,
// SIGTERM beendet das Portal. Nur freie Ports (nie 39000 bis 39002), keine Registry, keine Container.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { freierPort } from "./hilfen.ts";

const EINSTIEG = fileURLToPath(new URL("../src/dienst/start.ts", import.meta.url));

type Lauf = { kind: ChildProcess; ausgabe: () => string; ende: Promise<number | null> };

function starte(t: TestContext, env: Record<string, string>): Lauf {
  const basis: Record<string, string> = { ...(process.env as Record<string, string>) };
  for (const k of ["BRAIN_REGISTRY", "BRAIN_PORTAL_PORT", "BRAIN_PORTAL_KONFIG", "BRAIN_PORTAL_BIND"]) delete basis[k];
  const kind = spawn(process.execPath, [EINSTIEG], { env: { ...basis, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let ausgabe = "";
  kind.stdout?.on("data", (t: Buffer) => (ausgabe += t.toString("utf8")));
  kind.stderr?.on("data", (t: Buffer) => (ausgabe += t.toString("utf8")));
  const ende = new Promise<number | null>((ok) => kind.on("exit", (code) => ok(code)));
  t.after(() => {
    if (kind.exitCode === null && kind.signalCode === null) kind.kill("SIGKILL");
  });
  return { kind, ausgabe: () => ausgabe, ende };
}

async function warteAuf(text: () => string, muster: string, fristMs = 10_000): Promise<void> {
  const frist = Date.now() + fristMs;
  while (!text().includes(muster)) {
    if (Date.now() > frist) throw new Error(`"${muster}" nicht ausgegeben:\n${text()}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

function anfrage(port: number, pfad: string): Promise<{ status: number; text: string }> {
  return new Promise((ok, fehl) => {
    const r = request({ host: "127.0.0.1", port, path: pfad, headers: { host: `localhost:${port}` } }, (a) => {
      const teile: Buffer[] = [];
      a.on("data", (t: Buffer) => teile.push(t));
      a.on("end", () => ok({ status: a.statusCode ?? 0, text: Buffer.concat(teile).toString("utf8") }));
    });
    r.on("error", fehl);
    r.end();
  });
}

test("dienst/start sollte ohne Portangabe mit Exit-Code 2 und klarer Meldung abbrechen", async (t) => {
  const konfig = join(mkdtempSync(join(tmpdir(), "brain-test-start-")), "konfig.json");
  writeFileSync(konfig, JSON.stringify({ brains: [] }));

  const lauf = starte(t, { BRAIN_PORTAL_KONFIG: konfig });
  const code = await lauf.ende;

  assert.equal(code, 2);
  assert.match(lauf.ausgabe(), /BRAIN_PORTAL_PORT und BRAIN_PORTAL_KONFIG müssen gesetzt sein\./);
});

test("dienst/start sollte bei einem ungültigen Portal-Port mit Exit-Code 2 abbrechen", async (t) => {
  const konfig = join(mkdtempSync(join(tmpdir(), "brain-test-start-")), "konfig.json");
  writeFileSync(konfig, JSON.stringify({ brains: [] }));

  const lauf = starte(t, { BRAIN_PORTAL_PORT: "kein-port", BRAIN_PORTAL_KONFIG: konfig });
  const code = await lauf.ende;

  assert.equal(code, 2);
});

test("dienst/start sollte das Portal und die Brain-Ports binden, Hinweise zeigen, ein Brain nur bei Seitenaufruf starten und sich per SIGTERM beenden", async (t) => {
  const wurzel = mkdtempSync(join(tmpdir(), "brain-test-start-"));
  const inhalt = join(wurzel, "inhalt");
  mkdirSync(inhalt);
  const quartzKonfig = join(wurzel, "quartz.config.yaml");
  writeFileSync(quartzKonfig, "x: 1\n");
  const portal = await freierPort();
  const brainPort = await freierPort();
  const konfig = join(wurzel, "konfig.json");
  writeFileSync(
    konfig,
    JSON.stringify({
      brains: [
        { name: "alpha", titel: "Alpha", port: brainPort, inhalt, konfiguration: quartzKonfig },
        { name: "beta", hinweis: "Format 99 ohne Oberfläche" },
      ],
    }),
  );

  const lauf = starte(t, {
    BRAIN_PORTAL_PORT: String(portal),
    BRAIN_PORTAL_KONFIG: konfig,
    BRAIN_PORTAL_BIND: "127.0.0.1",
  });
  await warteAuf(lauf.ausgabe, `Portal bereit auf 127.0.0.1:${portal}`);

  const seite = await anfrage(portal, "/");
  assert.equal(seite.status, 200);
  assert.match(seite.text, /Alpha/);
  assert.match(seite.text, /Format 99 ohne Oberfläche/);

  const zustand = await anfrage(portal, "/api/zustand");
  assert.match(zustand.text, /"name":"alpha"/);
  assert.match(zustand.text, /"zustand":"gestoppt"/);

  const brain = await anfrage(brainPort, "/");
  assert.equal(brain.status, 503);
  assert.match(brain.text, /läuft nicht \(gestoppt\)/);

  lauf.kind.kill("SIGTERM");
  assert.equal(await lauf.ende, 0);
});
