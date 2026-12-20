// Auswahl externer Dateien (#307): ./brain fassungen --extern <name>/<relativer Pfad> legt nur die
// gewählten Dateien eines eingetragenen Ordners als Fassung an, nicht den ganzen Ordner.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gibtEs, lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Eintrag = { quelle: string; pfad: string; status: string; fassung?: string; original?: string };
type Register = { quellen: { id: string; pfad: string }[] };

/** Externer Ordner mit Sonderzeichen im Pfad, eingetragen als „ablage“. */
function repoMitAblage(dateien: Record<string, string>): { repo: string; ordner: string } {
  const ordner = join(mkdtempSync(join(tmpdir(), "wiki-auswahl-")), "Ablage (Kopie) #1");
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ordner, pfad)), { recursive: true });
    writeFileSync(join(ordner, pfad), inhalt);
  }
  const repo = neuesRepo();
  // ablage:kopie: Diese Tests prüfen die Kopie-Ablage; referenz ist der Default (Spec #195).
  schreibe(repo, { ".local/externe-quellen.txt": `ablage ablage:kopie ${ordner}\n` });
  return { repo, ordner };
}

const ABLAGE = {
  "Workshops/Protokoll (final) #2.md": "# Protokoll\n\nInhalt\n",
  "Workshops/Agenda.md": "# Agenda\n",
  "anderes.md": "anders\n",
};

test("--extern <name>/<relativer Pfad>: nur die gewählte Datei wird Fassung", () => {
  const { repo, ordner } = repoMitAblage(ABLAGE);

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "ablage/Workshops/Protokoll (final) #2.md");

  assert.deepEqual(
    ergebnis.map((e) => [e.status, e.quelle]),
    [["neu", "ablage"]],
  );
  assert.equal(ergebnis[0].original, join(ordner, "Workshops/Protokoll (final) #2.md"));
  assert.equal(lies(repo, ergebnis[0].fassung!), ABLAGE["Workshops/Protokoll (final) #2.md"]);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as Register;
  assert.deepEqual(
    register.quellen.map((q) => q.id),
    ["ablage"],
  );
  assert.doesNotMatch(lies(repo, "raw/quellenregister.json"), /Protokoll|Workshops|Ablage/);
});

test("--extern <name>/<unterordner>: alle Dateien des Unterordners; <name> allein: der ganze Eintrag", () => {
  const { repo } = repoMitAblage(ABLAGE);

  const unterordner = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "ablage/Workshops");
  assert.deepEqual(
    unterordner.map((e) => e.status),
    ["neu", "neu"],
  );

  const ganz = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "ablage");
  assert.deepEqual(ganz.map((e) => e.status).sort(), ["neu", "unverändert", "unverändert"]);
});

test("--extern mit Auswahl, die keine Datei trifft → Abbruch, nichts angelegt", () => {
  const { repo } = repoMitAblage(ABLAGE);

  const r = brainCli(repo, "fassungen", "--extern", "ablage/Workshops/Protokol.md");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /ablage\/Workshops\/Protokol\.md/);
  assert.equal(gibtEs(repo, "raw/fassungen/ablage"), false);
});

test("Auswahl ohne --extern → Abbruch", () => {
  const repo = neuesRepo();

  const r = brainCli(repo, "fassungen", "ablage/x.md");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /--extern/);
});

// Story 59 (Nachlese): Eine bestehende Quelle gezielt auf Änderungen prüfen, ohne ihren echten Pfad zu kennen.
test("--extern quelle:<id> bzw. extern:<name>/<hash>: nur diese Quelle prüfen, keine anderen Dateien anlegen", () => {
  const { repo, ordner } = repoMitAblage(ABLAGE);
  const [erfasst] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "ablage/Workshops/Protokoll (final) #2.md");
  assert.equal(erfasst.quelle, "ablage");

  const unveraendert = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "quelle:ablage");
  assert.deepEqual(
    unveraendert.map((e) => [e.status, e.quelle]),
    [["unverändert", "ablage"]],
  );

  writeFileSync(join(ordner, "Workshops/Protokoll (final) #2.md"), "# Protokoll\n\nInhalt, ergänzt\n");
  const geaendert = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", erfasst.pfad);
  assert.deepEqual(
    geaendert.map((e) => [e.status, e.quelle]),
    [["geändert", "ablage"]],
  );

  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as Register;
  assert.deepEqual(
    register.quellen.map((q) => q.id),
    ["ablage"],
  );
});

test("--extern quelle:<id>: unbekannte Quelle oder Quelle ohne bekannte Herkunft → Abbruch, nichts angelegt", () => {
  const { repo } = repoMitAblage(ABLAGE);
  schreibe(repo, { "raw/kopie.md": "Kopie\n" });
  brainCliJson(repo, "fassungen");

  const unbekannt = brainCli(repo, "fassungen", "--extern", "quelle:gibt-es-nicht");
  assert.notEqual(unbekannt.code, 0);
  assert.match(unbekannt.stderr, /gibt-es-nicht/);

  const ohneHerkunft = brainCli(repo, "fassungen", "--extern", "quelle:kopie");
  assert.notEqual(ohneHerkunft.code, 0);
  assert.match(ohneHerkunft.stderr, /Herkunft/);
  assert.equal(gibtEs(repo, "raw/fassungen/ablage"), false);
});

test("--extern mit Auswahl liest raw/ nicht: eine lose Datei dort wird keine Fassung", () => {
  const { repo } = repoMitAblage(ABLAGE);
  schreibe(repo, { "raw/lose.md": "lose\n" });

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "ablage/anderes.md");

  assert.deepEqual(
    ergebnis.map((e) => [e.status, e.quelle]),
    [["neu", "ablage"]],
  );
  assert.equal(gibtEs(repo, "raw/fassungen/lose"), false);
});

// Kandidaten für den nächsten Ingest finden, ohne in die Ordner zu schauen und ohne etwas anzulegen.
test("--extern --offen: listet die noch nicht erfassten Dateien (auch mit Auswahl), legt nichts an", () => {
  const { repo, ordner } = repoMitAblage(ABLAGE);
  brainCliJson(repo, "fassungen", "--extern", "ablage/Workshops/Agenda.md");
  const registerVorher = lies(repo, "raw/quellenregister.json");

  const offen = brainCliJson<{ ort: string; pfad: string; original: string }[]>(
    repo,
    "fassungen",
    "--extern",
    "--offen",
  );

  assert.deepEqual(
    offen.map((o) => o.ort),
    ["ablage/anderes.md", "ablage/Workshops/Protokoll (final) #2.md"],
  );
  assert.equal(offen[0].original, join(ordner, "anderes.md"));
  assert.match(offen[0].pfad, /^extern:ablage\/[0-9a-f]{12}$/);
  assert.equal(lies(repo, "raw/quellenregister.json"), registerVorher);

  const imUnterordner = brainCliJson<{ ort: string }[]>(repo, "fassungen", "--extern", "--offen", "ablage/Workshops");
  assert.deepEqual(
    imUnterordner.map((o) => o.ort),
    ["ablage/Workshops/Protokoll (final) #2.md"],
  );
});

test("--offen zusammen mit --nur-zuordnen → Abbruch; ohne --extern listet es lose Dateien (#386)", () => {
  const { repo } = repoMitAblage(ABLAGE);

  assert.equal(brainCli(repo, "fassungen", "--offen").code, 0);
  const beide = brainCli(repo, "fassungen", "--extern", "--offen", "--nur-zuordnen");
  assert.notEqual(beide.code, 0);
  assert.match(beide.stderr, /--nur-zuordnen/);
});

// Nachtrag 2 (#311): alle bekannten Quellen auf Änderungen prüfen, ohne neue Dateien anzulegen.
test("--extern --bekannte: geändert → neue Fassung (ältere bleibt), unverändert, neue Datei wird nicht angelegt", () => {
  const { repo, ordner } = repoMitAblage(ABLAGE);
  brainCliJson(repo, "fassungen", "--extern", "ablage/Workshops/Agenda.md", "ablage/Workshops/Protokoll (final) #2.md");
  writeFileSync(join(ordner, "Workshops/Agenda.md"), "# Agenda\n\nNeu\n");

  const ergebnis = brainCliJson<(Eintrag & { vorige?: string })[]>(repo, "fassungen", "--extern", "--bekannte");

  assert.deepEqual(ergebnis.map((e) => e.status).sort(), ["geändert", "unverändert"]);
  const geaendert = ergebnis.find((e) => e.status === "geändert")!;
  assert.equal(lies(repo, geaendert.fassung!), "# Agenda\n\nNeu\n");
  assert.equal(gibtEs(repo, geaendert.vorige!), true);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as Register;
  assert.equal(register.quellen.length, 2, "anderes.md ist unbekannt und wird nicht erfasst");
});

test("--extern --bekannte liest raw/ nicht", () => {
  const { repo } = repoMitAblage(ABLAGE);
  brainCliJson(repo, "fassungen", "--extern", "ablage/anderes.md");
  schreibe(repo, { "raw/lose.md": "lose\n" });

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "--bekannte");

  assert.deepEqual(
    ergebnis.map((e) => e.status),
    ["unverändert"],
  );
  assert.equal(gibtEs(repo, "raw/fassungen/lose"), false);
});

test("--bekannte ohne --extern oder mit --offen, --nur-zuordnen, Auswahl → Abbruch mit klarer Meldung", () => {
  const { repo } = repoMitAblage(ABLAGE);

  assert.match(brainCli(repo, "fassungen", "--bekannte").stderr, /--extern/);
  for (const andere of ["--offen", "--nur-zuordnen", "ablage"]) {
    const r = brainCli(repo, "fassungen", "--extern", "--bekannte", andere);
    assert.notEqual(r.code, 0, andere);
    assert.match(r.stderr, /--bekannte.*nicht kombinierbar/);
  }
  assert.equal(gibtEs(repo, "raw/fassungen/ablage"), false);
});
