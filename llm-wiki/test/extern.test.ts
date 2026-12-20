// Externe Quellen (#298): Ordner außerhalb des Repos, eingetragen in .local/externe-quellen.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { waehleAus, type ExterneDatei } from "../src/quellen/extern.ts";
import { BRAIN_CLI, lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Eintrag = { quelle: string; pfad: string; status: string; fassung: string; vorige?: string; original?: string };

/** Externer Ordner außerhalb des Test-Repos, mit Leerzeichen, # und Klammern im Pfad. */
function externerOrdner(dateien: Record<string, string>): string {
  const ordner = join(mkdtempSync(join(tmpdir(), "wiki-extern-")), "Geteilte Ablage (Kopie) #1");
  mkdirSync(ordner);
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ordner, pfad)), { recursive: true });
    writeFileSync(join(ordner, pfad), inhalt);
  }
  return ordner;
}

function eintragen(repo: string, zeilen: string): void {
  schreibe(repo, { ".local/externe-quellen.txt": zeilen });
}

test("--extern: Datei im externen Ordner → Status neu, Fassung in raw/, Register ohne echten Pfad", () => {
  const ordner = externerOrdner({ "Unterordner A/Protokoll (Entwurf) #3.md": "# Protokoll\n" });
  const repo = neuesRepo();
  // ablage:kopie, weil dieser Test die Bytes in raw/ prüft; referenz ist der Default (Spec #195).
  eintragen(repo, `# Externe Quellen\nablage ablage:kopie ${ordner}\n`);

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");

  assert.equal(ergebnis.length, 1);
  const [e] = ergebnis;
  assert.equal(e.status, "neu");
  assert.equal(e.quelle, "ablage");
  assert.match(e.pfad, /^extern:ablage\/[0-9a-f]{12}$/);
  assert.equal(e.original, join(ordner, "Unterordner A/Protokoll (Entwurf) #3.md"));
  assert.match(e.fassung, /^raw\/fassungen\/ablage\/[0-9a-f]{12}\.md$/);
  assert.equal(lies(repo, e.fassung), "# Protokoll\n");
  const register = lies(repo, "raw/quellenregister.json");
  assert.doesNotMatch(register, /Protokoll|Unterordner|Geteilte|wiki-extern/);
});

test("--extern: neuer Stand → Status geändert, neue Fassung, die ältere bleibt", () => {
  const ordner = externerOrdner({ "notiz.md": "alt\n" });
  const repo = neuesRepo();
  eintragen(repo, `ablage ablage:kopie ${ordner}\n`);
  const [erste] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");
  writeFileSync(join(ordner, "notiz.md"), "neu\n");

  const [zweite] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");

  assert.equal(zweite.status, "geändert");
  assert.equal(zweite.quelle, erste.quelle);
  assert.equal(zweite.vorige, erste.fassung);
  assert.equal(lies(repo, erste.fassung), "alt\n");
  assert.equal(lies(repo, zweite.fassung), "neu\n");
  assert.equal(lies(join(ordner), "notiz.md"), "neu\n");
});

test("--extern: einzelne Datei als Eintrag, Office-Sperrdateien werden übersprungen", () => {
  const ordner = externerOrdner({ "Folien (final).md": "# Folien\n", "~$Folien.docx": "sperre" });
  const repo = neuesRepo();
  eintragen(repo, `folien ${join(ordner, "Folien (final).md")}\nrest ${ordner}\n`);

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");

  const folien = ergebnis.find((e) => e.pfad === "extern:folien")!;
  assert.equal(folien.quelle, "folien");
  assert.equal(folien.status, "neu");
  // Dieselbe Datei im Ordnereintrag ist byte-gleich → doppelt; die Sperrdatei fehlt.
  assert.deepEqual(
    ergebnis.filter((e) => e.pfad !== "extern:folien").map((e) => [e.status, e.quelle]),
    [["doppelt", "folien"]],
  );
});

test("--extern: unlesbare Datei (z. B. Cloud-Platzhalter) → Status unlesbar, die übrigen laufen weiter", (t) => {
  if (process.getuid?.() === 0) return t.skip("als root ist jede Datei lesbar");
  const ordner = externerOrdner({ "a gesperrt.md": "a\n", "b.md": "b\n" });
  chmodSync(join(ordner, "a gesperrt.md"), 0o000);
  const repo = neuesRepo();
  eintragen(repo, `ablage ${ordner}\n`);

  const ergebnis = brainCliJson<(Eintrag & { fehler?: string })[]>(repo, "fassungen", "--extern");

  assert.deepEqual(
    ergebnis.map((e) => e.status),
    ["unlesbar", "neu"],
  );
  assert.match(ergebnis[0].fehler!, /EACCES/);
  assert.equal(ergebnis[0].fassung, undefined);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen.length, 1);
});

test("ohne --extern: externe Pfade werden nicht angefasst", () => {
  const repo = neuesRepo({ "raw/a.md": "a\n" });
  eintragen(repo, `ablage /gibt/es/nicht (wirklich) #2\n`);

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen");

  assert.deepEqual(
    ergebnis.map((e) => e.pfad),
    ["raw/a.md"],
  );
});

test("--extern: fehlender externer Pfad → klarer Abbruch", () => {
  const repo = neuesRepo();
  eintragen(repo, `ablage /gibt/es/nicht (wirklich) #2\n`);

  const r = brainCli(repo, "fassungen", "--extern");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /ablage/);
  assert.match(r.stderr, /im Container nicht eingehängt/);
  assert.match(r.stderr, /BRAIN_WURZEL/);
  assert.match(r.stderr, /--extern/);
});

/**
 * Startskript auf dem „Rechner“: Kopie von ./brain in einem Test-Repo, Docker durch ein
 * Skript ersetzt, das die Argumente von `docker run` zeilenweise aufzeichnet.
 */
function startskriptAufrufen(
  eintraege: string,
  ...argumente: string[]
): { code: number; stderr: string; run: string[] } {
  const repo = neuesRepo({
    "llm-wiki/Dockerfile": "FROM scratch\n",
    "llm-wiki/package.json": "{}\n",
    "llm-wiki/package-lock.json": "{}\n",
    ".local/externe-quellen.txt": eintraege,
    "docker-attrappe":
      '#!/bin/sh\ncase "$1" in\n  run) shift; printf \'%s\\n\' "$@" > "$(dirname "$0")/run.txt" ;;\nesac\nexit 0\n',
  });
  copyFileSync(BRAIN_CLI, join(repo, "brain"));
  chmodSync(join(repo, "docker-attrappe"), 0o755);
  const env = { ...process.env, BRAIN_IM_CONTAINER: "", BRAIN_DOCKER: join(repo, "docker-attrappe") };
  const r = spawnSync(join(repo, "brain"), argumente, { cwd: repo, env, encoding: "utf8" });
  const run = existsSync(join(repo, "run.txt")) ? lies(repo, "run.txt").split("\n") : [];
  return { code: r.status ?? -1, stderr: r.stderr, run };
}

test("Startskript: bei --extern jeder externe Pfad nur lesbar eingehängt, unter gleichem Pfad", () => {
  const ordner = externerOrdner({ "a.md": "a\n" });
  const datei = join(externerOrdner({ "b (v2) #1.md": "b\n" }), "b (v2) #1.md");

  const r = startskriptAufrufen(`# Kommentar\nablage ${ordner}\n\neinzeln ${datei}\n`, "fassungen", "--extern");

  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.run.includes(`${ordner}:${ordner}:ro`), r.run.join("\n"));
  assert.ok(r.run.includes(`${datei}:${datei}:ro`), r.run.join("\n"));
});

test("Startskript: ohne --extern keine externen Pfade eingehängt", () => {
  const ordner = externerOrdner({ "a.md": "a\n" });

  const r = startskriptAufrufen(`ablage ${ordner}\n`, "fassungen");

  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.run.length > 0);
  assert.ok(!r.run.some((a) => a.includes(ordner)), r.run.join("\n"));
});

test("Startskript: fehlender externer Pfad → Abbruch, ohne Docker zu starten", () => {
  const r = startskriptAufrufen(`ablage /gibt/es/nicht (wirklich) #2\n`, "fassungen", "--extern");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /ablage/);
  assert.match(r.stderr, /Pfad fehlt auf dem Rechner/);
  assert.ok(r.stderr.includes("/gibt/es/nicht (wirklich) #2"), r.stderr);
  assert.deepEqual(r.run, []);
});

test("--extern: ungültiger Eintrag → Abbruch mit Zeilennummer", () => {
  const repo = neuesRepo();
  eintragen(repo, `Ablage Groß relativ/pfad\n`);

  const r = brainCli(repo, "fassungen", "--extern");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Zeile 1/);
});

test("waehleAus sollte einen Ordner mit abschließenden Schrägstrichen in der Auswahl treffen, nur seine Dateien", () => {
  const dateien: ExterneDatei[] = [
    { pfad: "extern:ablage/abc", name: "x", original: "/o/ablage/unter/x.md", ort: "ablage/unter/x.md" },
    { pfad: "extern:andere", name: "y", original: "/o/andere.md", ort: "andere.md" },
  ];

  for (const auswahl of ["ablage", "ablage/", "ablage///"]) {
    const treffer = waehleAus(dateien, [auswahl], { quellen: [] });

    assert.deepEqual(
      treffer.map((d) => d.ort),
      ["ablage/unter/x.md"],
      auswahl,
    );
  }
});

test("--extern: doppelter Eintragsname → Abbruch mit Zeilennummer des zweiten Eintrags", () => {
  const repo = neuesRepo();
  const ordner = externerOrdner({ "a.txt": "Inhalt" });
  eintragen(repo, `ablage ${ordner}\nablage ${ordner}\n`);

  const r = brainCli(repo, "fassungen", "--extern");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Zeile 2: Name „ablage“ ist doppelt/);
});
