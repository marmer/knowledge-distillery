// Skill-Katalog (#368, ADR 0007): ./brain skill <name> liefert die Anleitung der laufenden Engine,
// ./brain stubs erzeugt die Stubs im Brain, ./brain pruefen meldet fehlende und veraltete Stubs.
// Erwartungen kommen aus den Skill-Quellen in llm-wiki/skills, nicht aus der Implementierung.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { katalog, skillAnleitung, stubInhalt } from "../src/skills.ts";
import { fixtureBrain } from "./fixture-brain.ts";
import { lies, brainCli } from "./hilfen.ts";

const SKILLS = fileURLToPath(new URL("../skills/", import.meta.url));
const NAMEN = readdirSync(SKILLS).sort();
type Befund = { regel: string; datei: string; meldung: string };
const stubBefunde = (wurzel: string): Befund[] =>
  (JSON.parse(brainCli(wurzel, "pruefen").stdout) as Befund[]).filter((b) => b.regel === "skill-stubs");
const stubPfad = (name: string) => `.agents/skills/${name}/SKILL.md`;
const linkPfad = (name: string) => `.claude/skills/${name}`;
const linkZiel = (name: string) => `../../.agents/skills/${name}`;
/** Der Soll-Zustand eines Stubs: echte Datei unter .agents/skills, Softlink darauf unter .claude/skills. */
const istStubMitLink = (brain: string, name: string): boolean =>
  lstatSync(join(brain, stubPfad(name))).isFile() &&
  lstatSync(join(brain, linkPfad(name))).isSymbolicLink() &&
  readlinkSync(join(brain, linkPfad(name))) === linkZiel(name);
/** Ein Brain im alten Zustand: echte Stub-Ordner unter .claude/skills, kein .agents. */
function altesBrain(): string {
  const brain = fixtureBrain();
  brainCli(brain, "stubs");
  for (const name of NAMEN) {
    const inhalt = lies(brain, stubPfad(name));
    rmSync(join(brain, linkPfad(name)));
    mkdirSync(join(brain, linkPfad(name)));
    writeFileSync(join(brain, linkPfad(name), "SKILL.md"), inhalt);
  }
  rmSync(join(brain, ".agents"), { recursive: true });
  return brain;
}

test("skill <name> über den CLI → Anleitung des Skills, ohne dass ein Brain nötig ist", () => {
  const ohneBrain = mkdtempSync(join(tmpdir(), "wiki-ohne-brain-"));

  const r = brainCli(ohneBrain, "skill", "brain-query");

  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, readFileSync(join(SKILLS, "brain-query", "SKILL.md"), "utf8"));
});

test("skill mit unbekanntem Namen → klare Meldung mit den bekannten Skills, Exit-Code ungleich 0", () => {
  const r = brainCli(fixtureBrain(), "skill", "gibt-es-nicht");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Unbekannter Skill: gibt-es-nicht/);
  for (const name of NAMEN) assert.match(r.stderr, new RegExp(name));
});

test("skill ohne Namen → Aufruf-Hinweis mit den bekannten Skills", () => {
  const r = brainCli(fixtureBrain(), "skill");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Aufruf: .*skill <name>/);
  assert.match(r.stderr, /brain-ingest/);
});

test("skillAnleitung liefert Hilfsdateien des Skills nach der Anleitung, mit Pfadangabe", () => {
  const katalog = mkdtempSync(join(tmpdir(), "wiki-katalog-"));
  mkdirSync(join(katalog, "beispiel", "vorlagen"), { recursive: true });
  writeFileSync(join(katalog, "beispiel", "SKILL.md"), "---\nname: beispiel\ndescription: x\n---\nAnleitung\n");
  writeFileSync(join(katalog, "beispiel", "vorlagen", "seite.md"), "Vorlage\n");

  const text = skillAnleitung("beispiel", katalog);

  assert.ok(text.startsWith("---\nname: beispiel"));
  assert.match(text, /Hilfsdatei: vorlagen\/seite\.md/);
  assert.ok(text.indexOf("Anleitung") < text.indexOf("Vorlage"));
  assert.ok(text.endsWith("Vorlage\n"));
});

test("stubs über den CLI → je Engine-Skill ein Stub mit Name, Beschreibung und Verweis auf den Befehl", () => {
  const brain = fixtureBrain();

  const r = brainCli(brain, "stubs");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(readdirSync(join(brain, ".agents", "skills")).sort(), NAMEN);
  assert.deepEqual(readdirSync(join(brain, ".claude", "skills")).sort(), NAMEN);
  for (const name of NAMEN) {
    assert.ok(istStubMitLink(brain, name), `${name}: Stub unter .agents, Softlink unter .claude`);
    const stub = lies(brain, stubPfad(name));
    const quelle = readFileSync(join(SKILLS, name, "SKILL.md"), "utf8");
    const beschreibung = /^description: (.*)$/m.exec(quelle)?.[1] as string;
    assert.match(stub, new RegExp(`^---\\nname: ${name}\\n`));
    assert.ok(stub.includes(`description: ${beschreibung}\n`));
    assert.ok(stub.includes(`./brain skill ${name}`));
    assert.ok(stub.length < quelle.length, "Stub trägt nicht die Anleitung selbst");
  }
});

test("stubs ist wiederholbar → zweiter Lauf meldet alles unverändert und fasst keine Datei an", () => {
  const brain = fixtureBrain();
  rmSync(join(brain, ".claude"), { recursive: true });
  rmSync(join(brain, ".agents"), { recursive: true });
  const erster = JSON.parse(brainCli(brain, "stubs").stdout);
  const zeiten = () => NAMEN.map((n) => lstatSync(join(brain, linkPfad(n))).mtimeMs);
  const stubZeiten = () => NAMEN.map((n) => statSync(join(brain, stubPfad(n))).mtimeMs);
  const stubVorher = stubZeiten();
  const vorher = zeiten();

  const zweiter = JSON.parse(brainCli(brain, "stubs").stdout);

  assert.deepEqual(erster.geschrieben.sort(), NAMEN);
  assert.deepEqual(zweiter.geschrieben, []);
  assert.deepEqual(zweiter.unveraendert.sort(), NAMEN);
  assert.deepEqual(zeiten(), vorher);
  assert.deepEqual(stubZeiten(), stubVorher);
});

test("pruefen meldet einen fehlenden und einen veralteten Stub, aktuelle nicht", () => {
  const brain = fixtureBrain();
  brainCli(brain, "stubs");
  assert.deepEqual(stubBefunde(brain), []);
  const [fehlt, veraltet] = NAMEN as [string, string];
  rmSync(join(brain, stubPfad(fehlt)));
  writeFileSync(join(brain, stubPfad(veraltet)), "---\nname: x\ndescription: alt\n---\nalt\n");

  const befunde = stubBefunde(brain);

  assert.equal(befunde.length, 2);
  const fehlend = befunde.find((b) => b.datei === stubPfad(fehlt));
  const alt = befunde.find((b) => b.datei === stubPfad(veraltet));
  assert.match(fehlend?.meldung ?? "", /fehlt.*\.\/brain stubs/);
  assert.match(alt?.meldung ?? "", /veraltet.*\.\/brain stubs/);
});

test("stubs repariert, was pruefen meldet", () => {
  const brain = fixtureBrain();
  brainCli(brain, "stubs");
  rmSync(join(brain, linkPfad(NAMEN[0] as string)));
  writeFileSync(join(brain, stubPfad(NAMEN[1] as string)), "alt\n");

  const r = JSON.parse(brainCli(brain, "stubs").stdout);

  assert.deepEqual(r.geschrieben.sort(), [NAMEN[0], NAMEN[1]].sort());
  assert.deepEqual(stubBefunde(brain), []);
});

test("eigene Brain-Skills bleiben unberührt und werden von pruefen nicht beanstandet", () => {
  const brain = fixtureBrain();
  mkdirSync(join(brain, ".claude/skills/eigener-ablauf"), { recursive: true });
  const eigen = "---\nname: eigener-ablauf\ndescription: nur hier\n---\nEigene Schritte\n";
  writeFileSync(join(brain, ".claude/skills/eigener-ablauf/SKILL.md"), eigen);

  brainCli(brain, "stubs");
  brainCli(brain, "stubs");

  assert.equal(lies(brain, ".claude/skills/eigener-ablauf/SKILL.md"), eigen);
  assert.equal(lstatSync(join(brain, ".claude/skills/eigener-ablauf")).isSymbolicLink(), false);
  assert.deepEqual(stubBefunde(brain), []);
});

test("pruefen meldet den alten Zustand (echte Stub-Ordner unter .claude/skills, kein .agents) mit Hinweis auf ./brain stubs", () => {
  const brain = altesBrain();

  const befunde = stubBefunde(brain);

  assert.ok(befunde.length >= NAMEN.length);
  for (const name of NAMEN) {
    const fehlend = befunde.find((b) => b.datei === stubPfad(name));
    const keinLink = befunde.find((b) => b.datei === linkPfad(name));
    assert.match(fehlend?.meldung ?? "", /fehlt.*\.\/brain stubs/, name);
    assert.match(keinLink?.meldung ?? "", /kein Softlink.*\.agents\/skills.*\.\/brain stubs/, name);
  }
});

test("stubs stellt den alten Zustand auf Softlinks um, lässt eigene Skills unberührt; zweiter Lauf ändert nichts", () => {
  const brain = altesBrain();
  mkdirSync(join(brain, ".claude/skills/eigener-ablauf"), { recursive: true });
  writeFileSync(join(brain, ".claude/skills/eigener-ablauf/SKILL.md"), "eigen\n");

  const erster = JSON.parse(brainCli(brain, "stubs").stdout);
  const zweiter = JSON.parse(brainCli(brain, "stubs").stdout);

  assert.deepEqual(erster.geschrieben.sort(), NAMEN);
  assert.deepEqual(zweiter.geschrieben, []);
  for (const name of NAMEN) assert.ok(istStubMitLink(brain, name), name);
  assert.deepEqual(stubBefunde(brain), []);
  assert.equal(lies(brain, ".claude/skills/eigener-ablauf/SKILL.md"), "eigen\n");
  assert.equal(lstatSync(join(brain, ".claude/skills/eigener-ablauf")).isSymbolicLink(), false);
});

test("pruefen meldet einen Softlink mit falschem Ziel; stubs richtet ihn", () => {
  const brain = fixtureBrain();
  brainCli(brain, "stubs");
  const name = NAMEN[0] as string;
  rmSync(join(brain, linkPfad(name)));
  symlinkSync("../../anderswo", join(brain, linkPfad(name)));

  assert.equal(stubBefunde(brain).length, 1);
  brainCli(brain, "stubs");

  assert.ok(istStubMitLink(brain, name));
  assert.deepEqual(stubBefunde(brain), []);
});

test("Brain ohne eingerichtete Stubs → pruefen bleibt still (Stubs entstehen erst mit ./brain stubs)", () => {
  assert.deepEqual(stubBefunde(fixtureBrain()), []);
});

test("alle Engine-Skills tragen den Präfix brain-; die Namen sind genau die der Spec (#371)", () => {
  assert.deepEqual(NAMEN, [
    "brain-anlegen",
    "brain-arc42",
    "brain-einrichten",
    "brain-ingest",
    "brain-lint",
    "brain-query",
    "brain-retro",
    "brain-ziel",
  ]);
  for (const name of NAMEN) {
    const anleitung = readFileSync(join(SKILLS, name, "SKILL.md"), "utf8");
    assert.match(anleitung, new RegExp(`^---\\nname: ${name}\\n`), `name in ${name}`);
  }
});

test("alte Skill-Namen aus der Zeit vor brain- bleiben unbekannt, die Meldung nennt die neuen", () => {
  const r = brainCli(fixtureBrain(), "skill", "init");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Unbekannter Skill: init/);
  assert.match(r.stderr, /brain-ziel/);
});

test("Anleitungen verweisen nur noch auf neue Skill-Namen (keine Altnamen als Skill-Verweis)", () => {
  const alt =
    /`(init|ingest|query|wiki-anlegen|wiki-arc42|wiki-lint|wiki-retro)`|Skill (init|ingest|query|wiki-[a-z0-9]+)\b/;
  for (const name of NAMEN) {
    const treffer = alt.exec(skillAnleitung(name));
    assert.equal(treffer, null, `${name}: ${treffer?.[0]}`);
  }
});

const beschreibungVon = (name: string): string =>
  /^description: (.*)$/m.exec(readFileSync(join(SKILLS, name, "SKILL.md"), "utf8"))?.[1] ?? "";

test("brain-einrichten (#389): description grenzt vorhandenes Brain gegen brain-anlegen ab, beide verweisen aufeinander", () => {
  const einrichten = beschreibungVon("brain-einrichten");
  const anlegen = beschreibungVon("brain-anlegen");

  assert.match(einrichten, /^Richtet/);
  assert.match(einrichten, /vorhandene/i);
  assert.match(einrichten, /brain-anlegen/);
  assert.match(anlegen, /brain-einrichten/);
  assert.match(anlegen, /neue/i);
});

test("brain-einrichten (#389): Anleitung nennt Voraussetzungen, einrichten mit Optionen, pruefen, die drei Ausgänge und den Ergebnisbericht", () => {
  const text = skillAnleitung("brain-einrichten");

  assert.match(text, /Docker/);
  assert.match(text, /Git/);
  assert.match(text, /engine-quelle/);
  assert.match(text, /\.\/brain einrichten \[--engine <pfad>\] \[--name <name>\]/);
  assert.match(text, /\.\/brain pruefen/);
  assert.match(text, /\.\/brain migrieren/);
  assert.match(text, /\.\/brain stubs/);
  assert.match(text, /--name/);
  assert.match(text, /\.\/brain liste/);
  assert.match(text, /\.\/startBrainUI\.sh portal/);
  assert.match(text, /brain-einrichten\/v1/);
});

test("brain-einrichten (#389): Brain ohne den neuen Stub → pruefen meldet genau den Hinweis auf ./brain stubs", () => {
  const brain = fixtureBrain();
  brainCli(brain, "stubs");
  rmSync(join(brain, stubPfad("brain-einrichten")));
  rmSync(join(brain, linkPfad("brain-einrichten")));

  const befunde = stubBefunde(brain);

  assert.equal(befunde.length, 2);
  assert.ok(befunde.every((b) => /\.\/brain stubs/.test(b.meldung) && /brain-einrichten/.test(b.meldung)));
});

test("die Engine selbst führt jeden Skill des Katalogs: .agents/skills als Link in den Katalog, .claude/skills als Link darauf", () => {
  const engine = fileURLToPath(new URL("../..", import.meta.url));
  const fehlt: string[] = [];
  for (const name of katalog()) {
    if (!linkIst(join(engine, ".agents/skills", name), `../../llm-wiki/skills/${name}`)) {
      fehlt.push(`ln -s ../../llm-wiki/skills/${name} .agents/skills/${name}`);
    }
    if (!linkIst(join(engine, ".claude/skills", name), `../../.agents/skills/${name}`)) {
      fehlt.push(`ln -s ../../.agents/skills/${name} .claude/skills/${name}`);
    }
  }
  assert.deepEqual(
    fehlt,
    [],
    `Neuer Skill im Katalog: Die Engine braucht dieselben Links wie die übrigen (im Engine-Wurzelordner ausführen, dann git add):\n${fehlt.join("\n")}`,
  );
});

function linkIst(pfad: string, ziel: string): boolean {
  try {
    return readlinkSync(pfad) === ziel;
  } catch {
    return false;
  }
}

test("stubInhalt sollte die Beschreibung mit ihrem Leerraum am Ende übernehmen, aber den Leerraum am Anfang abschneiden", () => {
  const ordner = mkdtempSync(join(tmpdir(), "skill-beschreibung-"));
  mkdirSync(join(ordner, "beispiel"));
  writeFileSync(
    join(ordner, "beispiel", "SKILL.md"),
    "---\nname: beispiel\ndescription:   Beschreibung mit Leerraum  \n---\n",
  );

  assert.match(stubInhalt("beispiel", ordner), /^description: Beschreibung mit Leerraum {2}$/m);
});

test("stubInhalt sollte bei leerer Beschreibung abbrechen, auch wenn nur Leerraum dasteht", () => {
  const ordner = mkdtempSync(join(tmpdir(), "skill-leer-"));
  mkdirSync(join(ordner, "leer"));
  writeFileSync(join(ordner, "leer", "SKILL.md"), "---\nname: leer\ndescription:    \n---\n");

  assert.throws(() => stubInhalt("leer", ordner), /description fehlt/);
});
