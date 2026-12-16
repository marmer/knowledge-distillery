// Lose Dateien in raw/ (#386): lesend auflisten, erfassen wie eine externe Datei, danach nicht mehr in raw/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brainCli, brainCliJson, gibtEs, lies, neuesRepo, schreibe } from "./hilfen.ts";

type Eintrag = { quelle: string; pfad: string; status: string; fassung: string; original?: string };
type Offen = { pfad: string };
type Hinweis = { regel: string; datei: string };

test("lose Datei in raw/: --offen nennt sie ohne etwas anzulegen, Erfassen legt Fassung an, zweiter Lauf unverändert", () => {
  const repo = neuesRepo({ "raw/Handnotiz.md": "# Notiz\n\nText.\n" });

  const offen = brainCliJson<Offen[]>(repo, "fassungen", "--offen");
  assert.deepEqual(
    offen.map((o) => o.pfad),
    ["raw/Handnotiz.md"],
  );
  assert.equal(gibtEs(repo, "raw/Handnotiz.md"), true);
  assert.equal(gibtEs(repo, "raw/fassungen/handnotiz"), false);

  const [erste, ...rest] = brainCliJson<Eintrag[]>(repo, "fassungen");
  assert.equal(rest.length, 0);
  assert.equal(erste.status, "neu");
  assert.equal(erste.quelle, "handnotiz");
  assert.match(erste.fassung, /^raw\/fassungen\/handnotiz\/[0-9a-f]{12}\.md$/);
  assert.equal(lies(repo, erste.fassung), "# Notiz\n\nText.\n");
  assert.equal(gibtEs(repo, "raw/Handnotiz.md"), false, "die lose Datei verschwindet aus raw/");

  const [zweite] = brainCliJson<Eintrag[]>(repo, "fassungen");
  assert.equal(zweite.status, "unverändert");
  assert.equal(zweite.fassung, erste.fassung);
  assert.deepEqual(brainCliJson<Offen[]>(repo, "fassungen", "--offen"), []);

  const hinweise = brainCliJson<Hinweis[]>(repo, "hinweise").filter((h) => h.regel === "herkunft-unbekannt");
  assert.deepEqual(
    hinweise.map((h) => h.datei),
    ["raw/Handnotiz.md"],
  );
});

test("dieselbe lose Datei mit neuem Inhalt erneut abgelegt → geändert, ältere Fassung bleibt", () => {
  const repo = neuesRepo({ "raw/notiz.md": "alt\n" });
  const [erste] = brainCliJson<Eintrag[]>(repo, "fassungen");
  schreibe(repo, { "raw/notiz.md": "neu\n" });

  const [zweite] = brainCliJson<Eintrag[]>(repo, "fassungen");

  assert.equal(zweite.status, "geändert");
  assert.equal(lies(repo, erste.fassung), "alt\n");
  assert.equal(lies(repo, zweite.fassung), "neu\n");
  assert.equal(gibtEs(repo, "raw/notiz.md"), false);
});

test("beschädigte Fassung einer erfassten losen Quelle wird weder gelöscht noch als neue Fassung erfasst", () => {
  const repo = neuesRepo({ "raw/notiz.md": "original\n" });
  const [erste] = brainCliJson<Eintrag[]>(repo, "fassungen");
  schreibe(repo, { [erste.fassung]: "beschädigt\n" });

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen");

  assert.deepEqual(ergebnis, []);
  assert.equal(lies(repo, erste.fassung), "beschädigt\n", "die Fassung bleibt liegen");
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as { quellen: { fassungen: unknown[] }[] };
  assert.equal(register.quellen[0].fassungen.length, 1);
});

test("externe Quellen bleiben unverändert: --extern --offen nennt nur externe Dateien, --bekannte und Auswahl ignorieren raw/", () => {
  const ordner = mkdtempSync(join(tmpdir(), "wiki-extern-"));
  mkdirSync(join(ordner, "ablage"));
  writeFileSync(join(ordner, "ablage", "extern.md"), "# Extern\n");
  const repo = neuesRepo({ "raw/lose.md": "lose\n" });
  schreibe(repo, { ".local/externe-quellen.txt": `ablage ${join(ordner, "ablage")}\n` });

  const offen = brainCliJson<{ ort: string; pfad: string; original: string }[]>(
    repo,
    "fassungen",
    "--extern",
    "--offen",
  );
  assert.deepEqual(
    offen.map((o) => o.ort),
    ["ablage/extern.md"],
  );
  assert.deepEqual(brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "--bekannte"), []);
  assert.equal(gibtEs(repo, "raw/lose.md"), true);

  const ausgewaehlt = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "ablage/extern.md");
  assert.deepEqual(
    ausgewaehlt.map((e) => [e.quelle, e.status]),
    [["ablage", "neu"]],
  );
  assert.equal(gibtEs(repo, "raw/lose.md"), true, "mit Auswahl bleibt raw/ unberührt");
  assert.equal(gibtEs(repo, "raw/fassungen/lose"), false);

  const alle = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");
  assert.deepEqual(alle.map((e) => [e.quelle, e.status]).sort(), [
    ["ablage", "unverändert"],
    ["lose", "neu"],
  ]);
});

test("Skill brain-ingest: Durchlauf ohne genannte Quelle zeigt beide Arten und nennt beide Wege bei leerem Ergebnis", () => {
  const skill = readFileSync(new URL("../skills/brain-ingest/SKILL.md", import.meta.url), "utf8");
  const durchlauf = skill.slice(skill.indexOf("**Durchlauf ohne genannte Quelle**"), skill.indexOf("**Paket:**"));
  assert.match(durchlauf, /fassungen --extern --bekannte/);
  assert.match(durchlauf, /fassungen --extern --offen/);
  assert.match(durchlauf, /`\.\/brain fassungen --offen`/);
  assert.match(durchlauf, /Register externer Quellen eintragen oder eine Datei nach `raw\/` legen/);
  assert.doesNotMatch(skill, /Lege keine Datei von Hand nach `raw\/`/);
});

test("fassungen sollte das Markenregister liegen lassen, wenn es lose Dateien in raw/ erfasst", () => {
  const repo = neuesRepo({ "raw/markenregister.json": '{ "widerspruch": 3 }\n' });

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen");

  assert.deepEqual(ergebnis, []);
  assert.equal(lies(repo, "raw/markenregister.json"), '{ "widerspruch": 3 }\n');
});

test("fassungen sollte das Markenregister liegen lassen, wenn das Quellenregister es schon als Quelle führt", () => {
  const register = {
    quellen: [
      {
        id: "markenregister",
        pfad: "raw/markenregister.json",
        fassungen: [
          {
            pruefsumme: "0".repeat(64),
            datei: "raw/fassungen/markenregister/000000000000.json",
            erkannt: "2026-01-01T00:00:00.000Z",
          },
        ],
      },
    ],
  };
  const repo = neuesRepo({
    "raw/quellenregister.json": JSON.stringify(register),
    "raw/markenregister.json": '{ "widerspruch": 4 }\n',
  });

  brainCli(repo, "fassungen");

  assert.equal(lies(repo, "raw/markenregister.json"), '{ "widerspruch": 4 }\n');
});
