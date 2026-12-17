// Registrieren und Auflisten (#388, ADR 0007): anlegen und einrichten tragen das Brain in die Registry der Engine
// ein (idempotent, Name aus --name, Titel oder Ordnername), ./brain liste zeigt die Einträge. Jeder Test nimmt
// eine eigene Registry-Datei (BRAIN_REGISTRY); Erwartungen sind Literale aus dem Ticket.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fixtureBrain } from "./fixture-brain.ts";
import { brainCliEnv, neuesRepo } from "./hilfen.ts";

const LAUNCHER = fileURLToPath(new URL("../launcher/brain", import.meta.url));
const ENGINE = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");

const temp = (praefix: string) => mkdtempSync(join(tmpdir(), praefix));
const registryNeu = () => join(temp("brain-reg-"), "registry.json");
const lies = (datei: string) => JSON.parse(readFileSync(datei, "utf8")) as { brains: Record<string, unknown>[] };

function anlegenMit(registry: string, ordner: string, ...zusatz: string[]) {
  const ziel = join(temp("brain-ziel-"), ordner);
  const r = brainCliEnv(neuesRepo(), { BRAIN_REGISTRY: registry }, "anlegen", ziel, ...zusatz);
  return { ziel, ...r };
}

/** Ein Brain mit Launcher, wie es ein Brain-Repo trägt; Titel optional. */
function brainMitLauncher(titel?: string): string {
  const wurzel = fixtureBrain("brain-format-2-leer");
  copyFileSync(LAUNCHER, join(wurzel, "brain"));
  chmodSync(join(wurzel, "brain"), 0o755);
  if (titel) writeFileSync(join(wurzel, "brain-konfig.json"), JSON.stringify({ format: 2, oberflaeche: { titel } }));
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

test("anlegen trägt das Brain ein: Name aus dem Ordnernamen, Ausgabe nennt Name und Startbefehl", () => {
  const registry = registryNeu();

  const r = anlegenMit(registry, "Kunde Ä Süd (2)");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(lies(registry).brains, [{ name: "kunde-ae-sued-2", wurzel: r.ziel, port: 39002 }]);
  const ausgabe = JSON.parse(r.stdout) as { registry: Record<string, string> };
  assert.equal(ausgabe.registry.name, "kunde-ae-sued-2");
  assert.equal(ausgabe.registry.status, "neu");
  assert.equal(ausgabe.registry.start, "./startBrainUI.sh start kunde-ae-sued-2");
});

test("anlegen --name wählt den Namen; ein ungültiger Name wird abgelehnt, ohne das Brain anzulegen", () => {
  const registry = registryNeu();
  const gut = anlegenMit(registry, "x", "--name", "mein-brain");
  assert.equal(gut.code, 0, gut.stderr);
  assert.equal(lies(registry).brains[0]?.name, "mein-brain");

  const schlecht = anlegenMit(registry, "y", "--name", "Mein Brain");
  assert.equal(schlecht.code, 2, schlecht.stderr);
  assert.match(schlecht.stderr, /Name/);
  assert.equal(existsSync(schlecht.ziel), false);
});

test("belegter Name bei anderer Wurzel → Ablehnung mit Hinweis auf --name, nichts angelegt, Registry unverändert", () => {
  const registry = registryNeu();
  anlegenMit(registry, "doppelt");
  const vorher = readFileSync(registry, "utf8");

  const r = anlegenMit(registry, "doppelt");

  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /„doppelt“/);
  assert.match(r.stderr, /--name/);
  assert.equal(existsSync(r.ziel), false, "das Brain wird bei abgelehntem Namen gar nicht erst angelegt");
  assert.equal(readFileSync(registry, "utf8"), vorher);

  const mitName = anlegenMit(registry, "doppelt", "--name", "doppelt-2");
  assert.equal(mitName.code, 0, mitName.stderr);
  assert.deepEqual(
    lies(registry).brains.map((b) => b.name),
    ["doppelt", "doppelt-2"],
  );
});

test("einrichten trägt ein: Name aus dem Titel der Oberfläche; zweiter Aufruf ändert nichts, auch nicht mit anderem --name", () => {
  const registry = registryNeu();
  const brain = brainMitLauncher("Leitstand Nord");

  const erst = einrichten(brain, registry);
  assert.equal(erst.code, 0, erst.stderr);
  assert.deepEqual(lies(registry).brains, [{ name: "leitstand-nord", wurzel: brain, port: 39002 }]);
  assert.match(erst.stdout, /leitstand-nord/);
  assert.match(erst.stdout, /\.\/startBrainUI\.sh start leitstand-nord/);
  const vorher = readFileSync(registry, "utf8");

  const zweit = einrichten(brain, registry, "--name", "anders");
  assert.equal(zweit.code, 0, zweit.stderr);
  assert.equal(readFileSync(registry, "utf8"), vorher, "gleiche Wurzel: keine Änderung, keine Umbenennung");
  assert.match(zweit.stdout, /bereits.*leitstand-nord/);
});

test("anlegen und danach einrichten: dieselbe Wurzel bleibt ein Eintrag", () => {
  const registry = registryNeu();
  const angelegt = anlegenMit(registry, "wiki-a");
  assert.equal(angelegt.code, 0, angelegt.stderr);
  copyFileSync(LAUNCHER, join(angelegt.ziel, "brain"));

  const r = einrichten(angelegt.ziel, registry);

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(lies(registry).brains, [{ name: "wiki-a", wurzel: angelegt.ziel, port: 39002 }]);
});

test("bestehende Einträge und Felder bleiben beim Schreiben erhalten", () => {
  const registry = registryNeu();
  mkdirSync(join(registry, ".."), { recursive: true });
  const alt = {
    version: 1,
    brains: [{ name: "alt", wurzel: "/b/alt", gruppe: "kunde-1", notiz: "bleibt" }],
    extra: { x: 1 },
  };
  writeFileSync(registry, JSON.stringify(alt));

  const r = anlegenMit(registry, "neu-dazu");

  assert.equal(r.code, 0, r.stderr);
  const nachher = JSON.parse(readFileSync(registry, "utf8")) as typeof alt;
  assert.deepEqual(nachher.brains[0], alt.brains[0]);
  assert.deepEqual(nachher.brains[1], { name: "neu-dazu", wurzel: r.ziel, port: 39002 });
  assert.equal(nachher.version, 1);
  assert.deepEqual(nachher.extra, { x: 1 });
});

test("fehlende Registry-Datei wird samt Ordner angelegt; kaputte führt zu klarer Meldung, Datei bleibt unberührt", () => {
  const tief = join(temp("brain-reg-"), "noch", "nicht", "da", "registry.json");
  const neu = anlegenMit(tief, "a");
  assert.equal(neu.code, 0, neu.stderr);
  assert.equal(lies(tief).brains.length, 1);

  const kaputt = registryNeu();
  writeFileSync(kaputt, "{ das ist kein json");
  const r = anlegenMit(kaputt, "b");
  assert.equal(r.code, 1);
  assert.match(r.stderr, /kein gültiges JSON/);
  assert.equal(readFileSync(kaputt, "utf8"), "{ das ist kein json");
  assert.equal(existsSync(r.ziel), false);
});

// --- ./brain liste ---

function liste(registry: string, ...argumente: string[]) {
  return brainCliEnv(tmpdir(), { BRAIN_REGISTRY: registry }, "liste", ...argumente);
}

test("liste zeigt Name, Wurzel, Titel, Port und Format; ein Brain außerhalb des Fensters mit Hinweis", () => {
  const registry = registryNeu();
  const a = fixtureBrain("brain-format-2-leer");
  writeFileSync(
    join(a, "brain-konfig.json"),
    JSON.stringify({ format: 2, oberflaeche: { titel: "Kunde A", port: 40000 } }),
  );
  const b = fixtureBrain("brain-format-2-leer");
  writeFileSync(join(b, "brain-konfig.json"), JSON.stringify({ format: 99 }));
  mkdirSync(join(registry, ".."), { recursive: true });
  writeFileSync(
    registry,
    JSON.stringify({
      brains: [
        { name: "alpha", wurzel: a, port: 40000 },
        { name: "beta", wurzel: b, port: 40001 },
      ],
    }),
  );

  const r = liste(registry);

  assert.equal(r.code, 0, r.stderr);
  const zeilen = r.stdout.trim().split("\n");
  assert.equal(zeilen.length, 2, r.stdout);
  assert.match(zeilen[0] as string, /^alpha\s+Kunde A\s+40000\s+2\s+/);
  assert.ok((zeilen[0] as string).endsWith(a));
  assert.match(zeilen[1] as string, /^beta\s+/);
  assert.ok((zeilen[1] as string).includes(b));
  assert.match(zeilen[1] as string, /abgelehnt.*Format 99/);
});

test("liste --json gibt Name, Wurzel, Titel, Port, Format und Hinweis maschinenlesbar aus", () => {
  const registry = registryNeu();
  const a = fixtureBrain("brain-format-2-leer");
  writeFileSync(join(a, "brain-konfig.json"), JSON.stringify({ format: 2, oberflaeche: { titel: "Kunde A" } }));
  mkdirSync(join(registry, ".."), { recursive: true });
  writeFileSync(registry, JSON.stringify({ brains: [{ name: "alpha", wurzel: a, port: 39002 }] }));

  const r = liste(registry, "--json");

  assert.deepEqual(JSON.parse(r.stdout), [{ name: "alpha", wurzel: a, titel: "Kunde A", port: 39002, format: 2 }]);
});

test("liste: leere Registry meldet das, fehlende Datei gilt als leere Registry", () => {
  const leer = registryNeu();
  mkdirSync(join(leer, ".."), { recursive: true });
  writeFileSync(leer, JSON.stringify({ brains: [] }));
  const r = liste(leer);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /Keine Brains registriert/);

  const fehlt = liste(registryNeu());
  assert.equal(fehlt.code, 0, fehlt.stderr);
  assert.match(fehlt.stdout, /Keine Brains registriert/);
});

test("Hilfe nennt test --host für die Hosthälfte des Launchers", () => {
  const r = spawnSync(join(ENGINE, "brain"), ["--help"], { encoding: "utf8" });
  assert.match(r.stdout, /^ {2}test --host /m);
});

test("Hilfe nennt liste und --name", () => {
  const r = spawnSync(join(ENGINE, "brain"), ["--help"], { encoding: "utf8" });
  assert.match(r.stdout, /^ {2}liste /m);
  assert.match(r.stdout, /anlegen <zielpfad> \[--engine-quelle <git-url>\] \[--name <name>\]/);
});

test("einrichten ohne Titel und ohne Name im Ordnernamen → Abbruch mit Hinweis auf --name, Registry bleibt unangetastet", () => {
  const registry = registryNeu();
  const wurzel = join(temp("brain-namenlos-"), "---");
  renameSync(neuesRepo(), wurzel);
  copyFileSync(LAUNCHER, join(wurzel, "brain"));
  chmodSync(join(wurzel, "brain"), 0o755);

  const r = einrichten(wurzel, registry);

  assert.equal(r.code, 2, r.stderr);
  assert.match(r.stderr, /--name/);
  assert.equal(existsSync(registry), false);
});

test("liste --json zeigt ein Brain mit ungültiger Oberflächenangabe als abgelehnt, mit Feldnamen und Format", () => {
  const wurzel = fixtureBrain();
  writeFileSync(join(wurzel, "brain-konfig.json"), '{"format": 2, "oberflaeche": {"port": "viel"}}');
  const registry = registryNeu();
  writeFileSync(registry, JSON.stringify({ brains: [{ name: "neu", wurzel }] }));

  const r = brainCliEnv(neuesRepo(), { BRAIN_REGISTRY: registry }, "liste", "--json");

  assert.equal(r.code, 0, r.stderr);
  const [zeile] = JSON.parse(r.stdout) as { name: string; format?: number; hinweis?: string }[];
  assert.equal(zeile.name, "neu");
  assert.equal(zeile.format, 2);
  assert.match(zeile.hinweis ?? "", /abgelehnt: .*port/);
});

test("einrichten ergänzt eine .gitignore ohne abschließenden Zeilenumbruch um die Zeile .brain/", () => {
  const registry = registryNeu();
  const brain = brainMitLauncher("Ohne Umbruch");
  writeFileSync(join(brain, ".gitignore"), "node_modules");

  const r = einrichten(brain, registry);

  assert.equal(r.code, 0, r.stderr);
  assert.equal(readFileSync(join(brain, ".gitignore"), "utf8"), "node_modules\n.brain/\n");
});
