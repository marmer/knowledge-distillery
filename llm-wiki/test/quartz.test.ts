// Quartz-Adapter der Brain-Laufzeit (quartz.ts) mit einem Dummy-bootstrap-cli statt Quartz: Arbeitskopie mit Softlinks
// auf Inhalt und gemeinsame Module, Ausschluss von Inhalt und Build-Resten des Images, frische Konfiguration bei jedem
// Start, Fehlstart bei fehlender Konfiguration. Nur temporäre Ordner und freie Ports.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { quartzConcurrency, quartzStarter } from "../src/laufzeit/quartz.ts";
import { erzeugeLaufzeit, type Laufzeit } from "../src/laufzeit/supervisor.ts";
import { freierPort } from "./hilfen.ts";

const DUMMY_QUARTZ = `
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";
writeFileSync("argv.json", JSON.stringify(process.argv.slice(2)));
const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
createServer((_q, r) => r.end("quartz")).listen(port, "127.0.0.1", () => console.log("serviert"));
`;

type Bauplatz = { wurzel: string; baum: string; arbeit: string; inhalt: string; konfiguration: string };

/** Quartz-Baum des Images mit Inhalt und Build-Resten, die die Arbeitskopie nicht übernehmen darf, plus Brain. */
function bauplatz(): Bauplatz {
  const wurzel = mkdtempSync(join(tmpdir(), "brain-test-quartz-"));
  const baum = join(wurzel, "image");
  mkdirSync(join(baum, "quartz"), { recursive: true });
  writeFileSync(join(baum, "quartz", "bootstrap-cli.mjs"), DUMMY_QUARTZ);
  mkdirSync(join(baum, "node_modules"));
  writeFileSync(join(baum, "node_modules", "gemeinsam.txt"), "image");
  mkdirSync(join(baum, "content"));
  writeFileSync(join(baum, "content", "bild.md"), "aus dem Image");
  mkdirSync(join(baum, "public"));
  mkdirSync(join(baum, ".git"));
  writeFileSync(join(baum, ".git", "HEAD"), "ref");
  const inhalt = join(wurzel, "brain-inhalt");
  mkdirSync(inhalt);
  writeFileSync(join(inhalt, "seite.md"), "aus dem Brain");
  const konfiguration = join(wurzel, "quartz.config.yaml");
  writeFileSync(konfiguration, "konfig: eins\n");
  return { wurzel, baum, arbeit: join(wurzel, "arbeit"), inhalt, konfiguration };
}

async function laufzeitFuer(platz: Bauplatz, t: TestContext): Promise<Laufzeit> {
  t.after(() => rmSync(platz.wurzel, { recursive: true, force: true }));
  const laufzeit = erzeugeLaufzeit({
    brains: [{ name: "alpha", inhalt: platz.inhalt, konfiguration: platz.konfiguration }],
    starter: quartzStarter({ baum: platz.baum, arbeit: platz.arbeit }),
    waechter: { beobachte: () => () => {} },
    ersterAnschluss: await freierPort(),
  });
  t.after(() => laufzeit.stoppeAlle());
  return laufzeit;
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

test("quartz sollte beim ersten Start eine Arbeitskopie mit Softlinks auf Inhalt und Module anlegen und die Konfiguration übernehmen", async (t) => {
  const platz = bauplatz();
  const laufzeit = await laufzeitFuer(platz, t);

  laufzeit.starte("alpha");
  await warteAuf(laufzeit, "laeuft");

  const kopie = join(platz.arbeit, "alpha");
  assert.ok(existsSync(join(kopie, "quartz", "bootstrap-cli.mjs")));
  assert.ok(lstatSync(join(kopie, "content")).isSymbolicLink());
  assert.equal(readlinkSync(join(kopie, "content")), platz.inhalt);
  assert.ok(lstatSync(join(kopie, "node_modules")).isSymbolicLink());
  assert.equal(readlinkSync(join(kopie, "node_modules")), join(platz.baum, "node_modules"));
  assert.equal(readFileSync(join(kopie, "quartz.config.yaml"), "utf8"), "konfig: eins\n");
});

test("quartz sollte weder Inhalt noch Build-Reste des Images in die Arbeitskopie übernehmen", async (t) => {
  const platz = bauplatz();
  const laufzeit = await laufzeitFuer(platz, t);

  laufzeit.starte("alpha");
  await warteAuf(laufzeit, "laeuft");

  const kopie = join(platz.arbeit, "alpha");
  assert.equal(readFileSync(join(kopie, "content", "seite.md"), "utf8"), "aus dem Brain");
  assert.equal(existsSync(join(kopie, "content", "bild.md")), false);
  assert.equal(existsSync(join(kopie, "public")), false);
  assert.equal(existsSync(join(kopie, ".git")), false);
});

test("quartz sollte bei jedem Start Konfiguration und Inhalt frisch übernehmen und Reste eines alten Builds entfernen", async (t) => {
  const platz = bauplatz();
  const laufzeit = await laufzeitFuer(platz, t);
  laufzeit.starte("alpha");
  await warteAuf(laufzeit, "laeuft");
  laufzeit.stoppe("alpha");
  writeFileSync(platz.konfiguration, "konfig: zwei\n");
  const kopie = join(platz.arbeit, "alpha");
  mkdirSync(join(kopie, "public"));
  writeFileSync(join(kopie, "public", "alt.html"), "alter Build");

  laufzeit.starte("alpha");
  await warteAuf(laufzeit, "laeuft");

  assert.equal(readFileSync(join(kopie, "quartz.config.yaml"), "utf8"), "konfig: zwei\n");
  assert.equal(existsSync(join(kopie, "public")), false);
});

test("quartz sollte --concurrency min(Kernzahl, 8) explizit im Startbefehl setzen (Quartz-Issue #2784)", async (t) => {
  const platz = bauplatz();
  const laufzeit = await laufzeitFuer(platz, t);

  laufzeit.starte("alpha");
  await warteAuf(laufzeit, "laeuft");

  const argv = JSON.parse(readFileSync(join(platz.arbeit, "alpha", "argv.json"), "utf8")) as string[];
  const stelle = argv.indexOf("--concurrency");
  assert.ok(stelle >= 0, "--concurrency fehlt im Startbefehl");
  assert.equal(argv[stelle + 1], String(Math.min(cpus().length, 8)));
  assert.equal(argv[stelle + 1], String(quartzConcurrency()));
});

test("quartzConcurrency sollte min(Kernzahl, 8) liefern und nie über 8 liegen", () => {
  assert.equal(quartzConcurrency(), Math.min(cpus().length, 8));
  assert.ok(quartzConcurrency() >= 1);
  assert.ok(quartzConcurrency() <= 8);
});

test("quartz sollte ohne Konfiguration nicht starten, sondern mit Ursache abstürzen", async (t) => {
  const platz = bauplatz();
  rmSync(platz.konfiguration);
  const laufzeit = await laufzeitFuer(platz, t);

  laufzeit.starte("alpha");
  await warteAuf(laufzeit, "abgestuerzt");

  assert.match(laufzeit.momentaufnahme()[0]?.ursache ?? "", /^Start fehlgeschlagen: ENOENT/);
});
