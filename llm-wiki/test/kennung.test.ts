// Sprechende Kennung bei der Auswahl und Hinweis beim Rechnerwechsel (#320):
// ./brain fassungen --extern <auswahl> --kennung <kennung> benennt eine neue Quelle;
// ./brain pruefen meldet Kennungen, die wie Pfad oder Dateiname aussehen;
// ./brain hinweise meldet Register-Namen, die auf diesem Rechner nicht eingetragen sind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { kennungAusText } from "../src/quellen/register.ts";
import { gibtEs, lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Eintrag = { quelle: string; status: string; fassung?: string };
type Befund = { regel: string; datei: string; meldung: string };

function repoMitAblage(dateien: Record<string, string>): string {
  const ordner = join(mkdtempSync(join(tmpdir(), "wiki-kennung-")), "Ablage (Kopie) #1");
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ordner, pfad)), { recursive: true });
    writeFileSync(join(ordner, pfad), inhalt);
  }
  const repo = neuesRepo();
  // ablage:kopie: Dieser Test prüft, dass die Fassung als Kopie in raw/ liegt; referenz ist der Default (Spec #195).
  schreibe(repo, { ".local/externe-quellen.txt": `ablage ablage:kopie ${ordner}\n` });
  return repo;
}

const ABLAGE = {
  "Workshops/Protokoll.md": "# Protokoll\n",
  "Agenda.md": "# Agenda\n",
  "Diagramm.puml": "@startuml\n",
  "Foto.jfif": "\xff",
};

/** Befunde von pruefen (Exit-Code 1 bei Befunden) nach aufbereiten, damit nur die Regel unter Test auftaucht. */
function pruefen(repo: string): Befund[] {
  brainCli(repo, "aufbereiten");
  return JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[];
}

function registerMit(quellen: { id: string; pfad: string }[]): Record<string, string> {
  return {
    "raw/quellenregister.json": JSON.stringify({ quellen: quellen.map((q) => ({ ...q, fassungen: [] })) }),
  };
}

test("--kennung benennt die neue Quelle; ohne Angabe bleibt der Eintragsname", () => {
  const repo = repoMitAblage(ABLAGE);

  const mit = brainCliJson<Eintrag[]>(
    repo,
    "fassungen",
    "--extern",
    "ablage/Workshops/Protokoll.md",
    "--kennung",
    "workshop-termine",
  );
  const ohne = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "ablage/Agenda.md");

  assert.deepEqual(
    mit.map((e) => [e.status, e.quelle]),
    [["neu", "workshop-termine"]],
  );
  assert.ok(gibtEs(repo, mit[0].fassung!));
  assert.match(mit[0].fassung!, /^raw\/fassungen\/workshop-termine\//);
  assert.deepEqual(
    ohne.map((e) => [e.status, e.quelle]),
    [["neu", "ablage"]],
  );
  assert.doesNotMatch(lies(repo, "raw/quellenregister.json"), /Protokoll|Workshops|Ablage|Agenda/);
});

test("--kennung wird eindeutig gemacht und lässt eine bekannte Quelle unberührt", () => {
  const repo = repoMitAblage(ABLAGE);
  brainCliJson(repo, "fassungen", "--extern", "ablage/Agenda.md", "--kennung", "termine");

  const zweite = brainCliJson<Eintrag[]>(
    repo,
    "fassungen",
    "--extern",
    "ablage/Workshops/Protokoll.md",
    "--kennung",
    "termine",
  );
  const nochmal = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "ablage/Agenda.md", "--kennung", "anders");

  assert.deepEqual(
    zweite.map((e) => e.quelle),
    ["termine-2"],
  );
  assert.deepEqual(
    nochmal.map((e) => [e.status, e.quelle]),
    [["unverändert", "termine"]],
  );
});

test("--kennung ohne --extern, ohne Auswahl, mit mehreren Dateien oder ohne Wert → Abbruch, nichts angelegt", () => {
  const repo = repoMitAblage(ABLAGE);
  const faelle = [
    ["--kennung", "x"],
    ["--extern", "--kennung", "x"],
    ["--extern", "ablage", "--kennung", "x"],
    ["--extern", "ablage/Agenda.md", "--kennung"],
    ["--extern", "ablage/Agenda.md", "--kennung", "///"],
  ];

  for (const argumente of faelle) {
    const r = brainCli(repo, "fassungen", ...argumente);
    assert.notEqual(r.code, 0, argumente.join(" "));
    assert.match(r.stderr, /--kennung/, argumente.join(" "));
  }
  assert.equal(gibtEs(repo, "raw/quellenregister.json"), false);
  assert.equal(gibtEs(repo, "raw/fassungen"), false);
});

test("fassungen sollte --kennung mit --offen abbrechen, ohne etwas anzulegen", () => {
  const repo = repoMitAblage(ABLAGE);

  const r = brainCli(repo, "fassungen", "--extern", "ablage/Agenda.md", "--kennung", "termine", "--offen");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /--kennung ist nicht kombinierbar mit --offen, --nur-zuordnen oder --bekannte/);
  assert.equal(gibtEs(repo, "raw/quellenregister.json"), false);
});

test("fassungen sollte --kennung mit --nur-zuordnen abbrechen, ohne etwas anzulegen", () => {
  const repo = repoMitAblage(ABLAGE);

  const r = brainCli(repo, "fassungen", "--extern", "ablage/Agenda.md", "--kennung", "termine", "--nur-zuordnen");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /--kennung ist nicht kombinierbar mit --offen, --nur-zuordnen oder --bekannte/);
  assert.equal(gibtEs(repo, "raw/quellenregister.json"), false);
});

test("fassungen sollte --kennung mit --bekannte abbrechen, ohne etwas anzulegen", () => {
  const repo = repoMitAblage(ABLAGE);

  const r = brainCli(repo, "fassungen", "--extern", "ablage/Agenda.md", "--kennung", "termine", "--bekannte");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /--kennung ist nicht kombinierbar mit --offen, --nur-zuordnen oder --bekannte/);
  assert.equal(gibtEs(repo, "raw/quellenregister.json"), false);
});

test("pruefen: Kennung, die wie Dateiname oder Pfad aussieht, wird gemeldet", () => {
  const repo = repoMitAblage(ABLAGE);
  brainCliJson(repo, "fassungen", "--extern", "ablage/Agenda.md", "--kennung", "Agenda.docx");
  brainCliJson(repo, "fassungen", "--extern", "ablage/Diagramm.puml", "--kennung", "Diagramm.puml");
  brainCliJson(repo, "fassungen", "--extern", "ablage/Foto.jfif", "--kennung", "Foto.jfif");
  brainCliJson(repo, "fassungen", "--extern", "ablage/Workshops/Protokoll.md", "--kennung", "workshop-termine");

  const befunde = pruefen(repo).filter((b) => b.regel === "kennung-pfad");

  assert.deepEqual(
    befunde.map((b) => b.datei),
    ["raw/quellenregister.json", "raw/quellenregister.json", "raw/quellenregister.json"],
  );
  assert.match(befunde[0].meldung, /agenda-docx/);
  assert.match(befunde[1].meldung, /diagramm-puml/);
  assert.match(befunde[2].meldung, /foto-jfif/);
  assert.doesNotMatch(befunde[0].meldung, /workshop-termine/);
});

test("pruefen: Kennung mit Pfadanfang (users-, home-) wird gemeldet", () => {
  const repo = neuesRepo(
    registerMit([
      { id: "users-max-notizen", pfad: "extern:ablage/aaaaaaaaaaaa" },
      { id: "home-max", pfad: "extern:ablage/bbbbbbbbbbbb" },
      { id: "homepage-ueberblick", pfad: "extern:ablage/cccccccccccc" },
    ]),
  );

  const befunde = pruefen(repo).filter((b) => b.regel === "kennung-pfad");

  assert.equal(befunde.length, 2);
});

test("pruefen: neutrale Kennungen (auch aus Dateinamen abgeleitet) sind unauffällig", () => {
  const repo = repoMitAblage(ABLAGE);
  brainCliJson(repo, "fassungen", "--extern", "ablage/Agenda.md", "--kennung", "workshop-termine");
  brainCliJson(repo, "fassungen", "--extern", "ablage/Workshops/Protokoll.md");

  assert.deepEqual(pruefen(repo), []);
});

test("hinweise: Name im Register, der hier nicht eingetragen ist → Herkunft hier nicht auflösbar", () => {
  const repo = repoMitAblage(ABLAGE);
  schreibe(
    repo,
    registerMit([
      { id: "termine", pfad: "extern:ablage/aaaaaaaaaaaa" },
      { id: "fremd", pfad: "extern:anderer-rechner/bbbbbbbbbbbb" },
      { id: "kopie", pfad: "raw/kopie.md" },
    ]),
  );

  const hinweise = brainCliJson<Befund[]>(repo, "hinweise").filter((h) => h.regel === "herkunft-nicht-aufloesbar");

  assert.deepEqual(
    hinweise.map((h) => h.datei),
    ["extern:anderer-rechner/bbbbbbbbbbbb"],
  );
  assert.match(hinweise[0].meldung, /Herkunft hier nicht auflösbar/);
  assert.match(hinweise[0].meldung, /fremd/);
  assert.match(hinweise[0].meldung, /anderer-rechner/);

  schreibe(repo, {
    ".local/externe-quellen.txt": lies(repo, ".local/externe-quellen.txt") + "anderer-rechner /irgendwo\n",
  });
  const danach = brainCliJson<Befund[]>(repo, "hinweise").filter((h) => h.regel === "herkunft-nicht-aufloesbar");
  assert.deepEqual(danach, []);
});

test("hinweise: ganz ohne eingetragene externe Quellen meldet jeden externen Namen", () => {
  const repo = neuesRepo(registerMit([{ id: "termine", pfad: "extern:ablage" }]));

  const hinweise = brainCliJson<Befund[]>(repo, "hinweise").filter((h) => h.regel === "herkunft-nicht-aufloesbar");

  assert.equal(hinweise.length, 1);
});

test("kennungAusText sollte Striche am Rand entfernen und Folgen von Sonderzeichen zu einem Strich machen", () => {
  assert.equal(kennungAusText("---Ärger  Öl!!ß---"), "aerger-oel-ss");
  assert.equal(kennungAusText("a---b"), "a-b");
  assert.equal(kennungAusText("!!!"), "");
});

test("pruefen: Kennung mit Laufwerksbuchstaben vor dem Pfadanfang nennt den Kern in der Meldung", () => {
  const repo = neuesRepo(registerMit([{ id: "c-users-altlast", pfad: "extern:ablage/aaaaaaaaaaaa" }]));

  const befunde = pruefen(repo).filter((b) => b.regel === "kennung-pfad");

  assert.equal(befunde.length, 1);
  assert.match(befunde[0].meldung, /beginnt wie ein Pfad \(„c-users-…“\)/);
});
