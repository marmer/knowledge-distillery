// Migration Format 1 → 2 (#373, ADR 0007): ./brain migrieren hebt ein Brain im Format 1 auf Format 2.
// Erwartung ist jeweils das eingefrorene Fixture des Formats 2 (fixtures/brain-format-2[-leer]), nicht die
// Implementierung. Format 1 ist als eigenes Fixture eingefroren (alte Namen: wiki-konfig.json, x-wiki-*, Launcher
// wiki, .wiki/, Skill-Stubs init/ingest/query/wiki-*).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { AKTUELLE_FORMAT_VERSION } from "../src/brain.ts";
import { migrieren } from "../src/befehle/migrieren.ts";
import { format1Nach2 } from "../src/migration/format-1-nach-2.ts";
import { baum, BRAIN_FORMAT_1, FIXTURES, fixtureBrain } from "./fixture-brain.ts";
import { BRAIN_CLI, gibtEs, lies, schreibe, brainCli } from "./hilfen.ts";

const BRAIN_FORMAT_1_PFAD = join(FIXTURES, BRAIN_FORMAT_1);
const FORMAT_2 = join(FIXTURES, "brain-format-2");
const FORMAT_2_LEER = join(FIXTURES, "brain-format-2-leer");

const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.org", ...args], {
    cwd,
    encoding: "utf8",
  });
  return { code: r.status ?? -1, stdout: r.stdout.trim(), stderr: r.stderr };
};

/** Ein Git-Repo mit einem Commit des Fixtures (ein Brain-Repo im Zustand vor der Migration). */
function brainRepo(fixture: string): string {
  const wurzel = fixtureBrain(fixture);
  assert.equal(git(wurzel, "init", "--quiet", "--initial-branch=main").code, 0);
  assert.equal(git(wurzel, "add", "-A").code, 0);
  assert.equal(git(wurzel, "commit", "--quiet", "-m", "Ausgangsstand").code, 0);
  return wurzel;
}

const anzahlCommits = (wurzel: string): number => Number(git(wurzel, "rev-list", "--count", "HEAD").stdout);
type Befund = { regel: string; datei: string; meldung: string };
const pruefen = (wurzel: string): Befund[] => JSON.parse(brainCli(wurzel, "pruefen").stdout) as Befund[];

test("Format 2 ist das aktuelle Format", () => {
  assert.equal(AKTUELLE_FORMAT_VERSION, 2);
});

test("migrieren: Fixture Format 1 wird zum Fixture Format 2 (Migrationstest)", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);

  const r = brainCli(brain, "migrieren");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(baum(brain), baum(FORMAT_2));
});

test("migrieren: leeres Fixture Format 1 wird zum leeren Fixture Format 2, alte Stub-Ordner verschwinden", () => {
  const brain = brainRepo("brain-format-1-leer");

  const r = brainCli(brain, "migrieren");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(baum(brain), baum(FORMAT_2_LEER));
  assert.equal(gibtEs(brain, ".claude/skills/init"), false);
  assert.equal(gibtEs(brain, ".claude/skills/wiki-lint"), false);
});

test("migrieren: pruefen meldet vor und nach der Migration dasselbe", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);
  const vorher = pruefen(brain);
  assert.deepEqual(
    vorher.map((b) => b.regel),
    ["beleg-fehlt"],
    "das Fixture hat genau einen eingebauten Befund, sonst vergliche der Test zwei leere Listen",
  );

  assert.equal(brainCli(brain, "migrieren").code, 0);

  assert.deepEqual(pruefen(brain), vorher);
});

test("migrieren: genau ein Commit, Arbeitsbaum danach sauber", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);
  const vorher = anzahlCommits(brain);

  assert.equal(brainCli(brain, "migrieren").code, 0);

  assert.equal(anzahlCommits(brain), vorher + 1);
  assert.equal(git(brain, "status", "--porcelain").stdout, "");
  assert.match(git(brain, "log", "-1", "--format=%s").stdout, /Format 2/);
});

test("migrieren: Skill-Werte in bestehenden Seiten und Historisches bleiben unverändert", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);
  const protokoll = lies(brain, "content/log.md");
  const eintraege = readdirSync(join(brain, "protokoll")).sort();

  assert.equal(brainCli(brain, "migrieren").code, 0);

  assert.match(lies(brain, "content/ziel.md"), /^x-brain-skill: init\/v6$/m);
  assert.match(lies(brain, "content/komponenten/archiv-nord.md"), /^x-brain-skill: ingest\/v7$/m);
  assert.equal(lies(brain, "content/log.md"), protokoll);
  assert.deepEqual(readdirSync(join(brain, "protokoll")).sort(), eintraege);
});

test("migrieren: ein Brain im aktuellen Format → nichts zu tun, kein Commit", () => {
  const brain = brainRepo("brain-format-2");
  const vorher = anzahlCommits(brain);

  const r = brainCli(brain, "migrieren");

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /aktuell|nichts zu tun/i);
  assert.equal(anzahlCommits(brain), vorher);
});

test("migrieren mit ungesicherten Änderungen → abgelehnt, nichts verändert", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);
  schreibe(brain, { "content/notiz.md": "ungesichert\n" });
  const vorher = baum(brain);

  const r = brainCli(brain, "migrieren");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /commit/i);
  assert.deepEqual(baum(brain), vorher);
});

test("migrieren: scheitert ein Schritt, kommt der Arbeitsbaum zurück, unversionierte Nutzerdateien bleiben", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);
  // Ein kaputter Symlink lässt den Schritt beim Lesen der Seiten scheitern, nachdem er schon geschrieben hat.
  symlinkSync("gibt-es-nicht", join(brain, "content", "kaputt.md"));
  assert.equal(git(brain, "add", "-A").code, 0);
  assert.equal(git(brain, "commit", "--quiet", "-m", "kaputter Link").code, 0);
  // Nicht ignorierte, unversionierte Datei in .brain/ (vom Sauberkeitstest ausgenommen): gehört den Kuratierenden.
  schreibe(brain, { ".brain/notiz.txt": "meine Notiz\n" });
  const vorher = git(brain, "ls-files", "--cached", "--others", "--exclude-standard").stdout;
  const konfigVorher = lies(brain, "wiki-konfig.json");

  const r = brainCli(brain, "migrieren");

  assert.equal(r.code, 1, r.stderr);
  assert.match(r.stderr, /Migration fehlgeschlagen/);
  assert.equal(lies(brain, ".brain/notiz.txt"), "meine Notiz\n");
  assert.equal(lies(brain, "wiki-konfig.json"), konfigVorher);
  assert.equal(git(brain, "ls-files", "--cached", "--others", "--exclude-standard").stdout, vorher);
  assert.equal(git(brain, "status", "--porcelain", "--", ".", ":!.brain").stdout, "");
});

test("migrieren außerhalb eines Git-Repos → abgelehnt, nichts verändert", () => {
  const brain = fixtureBrain(BRAIN_FORMAT_1);
  const vorher = baum(brain);

  const r = brainCli(brain, "migrieren");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Git/);
  assert.deepEqual(baum(brain), vorher);
});

test("migrieren: Brain außerhalb des Fensters (zu neu) → abgelehnt mit Begründung", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);
  schreibe(brain, { "wiki-konfig.json": '{"format": 99}\n' });
  git(brain, "commit", "--quiet", "-am", "zu neu");

  const r = brainCli(brain, "migrieren");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Format 99/);
  assert.match(r.stderr, /neuere Engine/);
});

test("migrieren: der lokale Ordner .wiki wird zu .brain (nicht versioniert)", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);
  mkdirSync(join(brain, ".wiki"));
  writeFileSync(join(brain, ".wiki", "engine.yaml"), "typ: pfad\npfad: /irgendwo\n");

  assert.equal(brainCli(brain, "migrieren").code, 0);

  assert.equal(readFileSync(join(brain, ".brain", "engine.yaml"), "utf8"), "typ: pfad\npfad: /irgendwo\n");
  assert.equal(existsSync(join(brain, ".wiki")), false);
  assert.equal(git(brain, "status", "--porcelain").stdout, "");
});

test("migrieren: eine vorhandene, abweichende AGENTS.md des Brains bleibt unberührt", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);
  schreibe(brain, { "AGENTS.md": "## Eigene Regeln\n" });
  git(brain, "commit", "--quiet", "-am", "eigene Regeln");

  const r = brainCli(brain, "migrieren");

  assert.equal(r.code, 0, r.stderr);
  assert.equal(lies(brain, "AGENTS.md"), "## Eigene Regeln\n");
  assert.match(r.stdout, /AGENTS\.md/);
});

test("migrieren: eigene Skills neben den Stubs und eine eigene .gitignore-Zeile bleiben", () => {
  const brain = brainRepo("brain-format-1-leer");
  schreibe(brain, {
    ".claude/skills/mein-skill/SKILL.md": "---\nname: mein-skill\ndescription: x\n---\n",
    ".gitignore": ".local/\n.wiki/\nmeins/\n",
  });
  git(brain, "add", "-A");
  git(brain, "commit", "--quiet", "-m", "eigene Dinge");

  assert.equal(brainCli(brain, "migrieren").code, 0);

  assert.ok(gibtEs(brain, ".claude/skills/mein-skill/SKILL.md"));
  assert.equal(
    lies(brain, ".gitignore"),
    ".local/\n.brain/\n\n# JetBrains IDE\n.idea/\n*.iml\n*.iws\n*.ipr\nout/\nmeins/\n",
  );
});

test("migrieren sollte eine fehlende .gitignore mit dem Standard-Inhalt anlegen", () => {
  const brain = brainRepo("brain-format-1-leer");
  rmSync(join(brain, ".gitignore"));
  git(brain, "add", "-A");
  git(brain, "commit", "--quiet", "-m", "ohne .gitignore");

  assert.equal(brainCli(brain, "migrieren").code, 0);

  assert.equal(lies(brain, ".gitignore"), ".local/\n.brain/\n\n# JetBrains IDE\n.idea/\n*.iml\n*.iws\n*.ipr\nout/\n");
});

test("migrieren sollte eine .gitignore ohne abschließenden Zeilenumbruch auf den Standard-Inhalt bringen", () => {
  const brain = brainRepo("brain-format-1-leer");
  schreibe(brain, { ".gitignore": ".local/\n.wiki/" });
  git(brain, "add", "-A");
  git(brain, "commit", "--quiet", "-m", "ohne Zeilenumbruch");

  assert.equal(brainCli(brain, "migrieren").code, 0);

  assert.equal(lies(brain, ".gitignore"), ".local/\n.brain/\n\n# JetBrains IDE\n.idea/\n*.iml\n*.iws\n*.ipr\nout/\n");
});

test("migrieren sollte eine .gitignore, die dem Standard-Inhalt entspricht, unverändert lassen", () => {
  const brain = brainRepo("brain-format-1-leer");
  schreibe(brain, { ".gitignore": ".local/\n.brain/\n\n# JetBrains IDE\n.idea/\n*.iml\n*.iws\n*.ipr\nout/\n" });
  git(brain, "add", "-A");
  git(brain, "commit", "--quiet", "-m", "Standard-gitignore");

  const r = brainCli(brain, "migrieren");

  assert.equal(r.code, 0, r.stderr);
  const json = JSON.parse(r.stdout) as { dateien: string[] };
  assert.equal(json.dateien.includes(".gitignore"), false, json.dateien.join(", "));
});

test("schreibender Befehl im Format 1 → „bitte migrieren“, nichts verändert", () => {
  const brain = fixtureBrain(BRAIN_FORMAT_1);
  const vorher = baum(brain);

  for (const befehl of [["protokoll", "text"], ["aufbereiten"], ["stubs"]]) {
    const r = brainCli(brain, ...befehl);

    assert.notEqual(r.code, 0, befehl.join(" "));
    assert.match(r.stderr, /bitte migrieren/, befehl.join(" "));
  }
  assert.deepEqual(baum(brain), vorher);
});

test("lesende Befehle laufen im Format 1 (im Fenster)", () => {
  const brain = fixtureBrain(BRAIN_FORMAT_1);

  const pruefenErgebnis = brainCli(brain, "pruefen");

  assert.equal(pruefenErgebnis.code, 1, pruefenErgebnis.stderr);
  assert.deepEqual(
    (JSON.parse(pruefenErgebnis.stdout) as Befund[]).map((b) => b.regel),
    ["beleg-fehlt"],
    "der eingebaute Befund des Fixtures, sonst nichts",
  );
  assert.equal(brainCli(brain, "kennzahlen").code, 0);
});

test("migrieren in der Engine selbst → abgelehnt (die Engine ist kein Brain)", () => {
  const engine = dirname(BRAIN_CLI);

  const r = brainCli(engine, "migrieren");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Engine/);
});

test("neues Konfigurationsfeld: migrierte Konfiguration trägt Format 2 und die Engine-Quelle", () => {
  const brain = brainRepo(BRAIN_FORMAT_1);
  schreibe(brain, { "wiki-konfig.json": '{"format": 1, "engine-quelle": "https://example.org/engine.git"}\n' });
  git(brain, "commit", "--quiet", "-am", "Quelle");

  assert.equal(brainCli(brain, "migrieren").code, 0);

  assert.deepEqual(JSON.parse(lies(brain, "brain-konfig.json")), {
    format: 2,
    "engine-quelle": "https://example.org/engine.git",
  });
  assert.equal(gibtEs(brain, "wiki-konfig.json"), false);
});

test("format1Nach2 sollte x-wiki-Felder auch bei CRLF-Zeilenenden und am Dateiende umbenennen, den Text lassen", () => {
  const wurzel = fixtureBrain(BRAIN_FORMAT_1);
  schreibe(wurzel, {
    "content/quellen/crlf.md": "---\r\ntype: quelle\r\nx-wiki-skill: ingest/v7\r\n---\r\n\r\nText x-wiki-bleibt\r\n",
    "content/quellen/ende.md": "---\ntype: quelle\nx-wiki-skill: init/v6\n---",
  });

  format1Nach2(wurzel);

  assert.equal(
    lies(wurzel, "content/quellen/crlf.md"),
    "---\r\ntype: quelle\r\nx-brain-skill: ingest/v7\r\n---\r\n\r\nText x-wiki-bleibt\r\n",
  );
  assert.equal(lies(wurzel, "content/quellen/ende.md"), "---\ntype: quelle\nx-brain-skill: init/v6\n---");
});

test("format1Nach2 sollte x-wiki- nur am Zeilenanfang umbenennen, auch nach Einzug und „- “, mitten in der Zeile nicht", () => {
  const wurzel = fixtureBrain(BRAIN_FORMAT_1);
  schreibe(wurzel, {
    "content/quellen/einzug.md":
      "---\ntype: quelle\n  x-wiki-einzug: a\n- x-wiki-liste: b\nmitte x-wiki-mitte: c\n- x-wiki-\n---\n",
  });

  format1Nach2(wurzel);

  assert.equal(
    lies(wurzel, "content/quellen/einzug.md"),
    "---\ntype: quelle\n  x-brain-einzug: a\n- x-brain-liste: b\nmitte x-wiki-mitte: c\n- x-brain-\n---\n",
  );
});

test("migrieren: ein Brain in einem Unterordner eines Git-Repos → abgelehnt, nichts verändert", () => {
  const repo = brainRepo(BRAIN_FORMAT_1);
  const unter = join(repo, "unterordner");
  mkdirSync(unter);
  cpSync(BRAIN_FORMAT_1_PFAD, unter, { recursive: true, verbatimSymlinks: true });
  const vorher = baum(unter);
  const commits = anzahlCommits(repo);

  assert.throws(() => migrieren(unter, []), /nicht die Wurzel eines Git-Repos/);

  assert.deepEqual(baum(unter), vorher);
  assert.equal(anzahlCommits(repo), commits);
});

test("migrieren: scheitert nach dem Schreiben der Stubs, bleibt die fremde Datei im Stub-Ordner, fällt nur der neue Stub weg", () => {
  const brain = fixtureBrain(BRAIN_FORMAT_1);
  // AGENTS.md als Ordner: der Schritt liest sie nach den Stubs und scheitert dort (EISDIR).
  rmSync(join(brain, "AGENTS.md"));
  mkdirSync(join(brain, "AGENTS.md"));
  writeFileSync(join(brain, "AGENTS.md", "notiz.md"), "x\n");
  // Eigener Skill im Stub-Ordner, ignoriert (Wirkung wie ein eigener Eintrag der .gitignore): er bleibt beim Rückbau.
  writeFileSync(join(brain, ".gitignore"), `${readFileSync(join(brain, ".gitignore"), "utf8")}.agents/skills/eigen/\n`);
  mkdirSync(join(brain, ".agents", "skills", "eigen"), { recursive: true });
  writeFileSync(join(brain, ".agents", "skills", "eigen", "SKILL.md"), "eigen\n");
  assert.equal(git(brain, "init", "--quiet", "--initial-branch=main").code, 0);
  assert.equal(git(brain, "add", "-A").code, 0);
  assert.equal(git(brain, "commit", "--quiet", "-m", "Ausgangsstand").code, 0);

  const r = brainCli(brain, "migrieren");

  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /Migration fehlgeschlagen.*EISDIR/);
  assert.equal(lies(brain, ".agents/skills/eigen/SKILL.md"), "eigen\n");
  assert.deepEqual(readdirSync(join(brain, ".agents", "skills")), ["eigen"]);
  assert.equal(git(brain, "status", "--porcelain", "--", ".", ":!.brain").stdout, "");
});
