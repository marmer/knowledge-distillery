// Changelog der Beispiel-Instanz (#377): abgeleitete Seite CHANGELOG.md aus changelog-daten.json (ADR 0004).
import { test } from "node:test";
import assert from "node:assert/strict";
import { gibtEs, lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";
import { ausMergeRequests, ausPullRequests } from "../src/wiki/changelog.ts";

const DATEN = JSON.stringify({
  eintraege: [
    { mr: 10, ticket: 5, titel: "Erste Änderung", gemergt: "2026-01-02" },
    { mr: 12, ticket: 7, titel: "Dritte Änderung", gemergt: "2026-03-04" },
    { mr: 11, ticket: 6, titel: "Zweite Änderung", gemergt: "2026-03-04" },
  ],
});

test("aufbereiten erzeugt CHANGELOG.md aus den Daten, neueste oben", () => {
  const brain = neuesRepo({ "changelog-daten.json": DATEN });

  const geaendert = brainCliJson<string[]>(brain, "aufbereiten");

  assert.ok(geaendert.includes("CHANGELOG.md"));
  const text = lies(brain, "CHANGELOG.md");
  assert.match(text, /Erzeugt von \.\/brain aufbereiten/);
  const stellen = ["Dritte Änderung", "Zweite Änderung", "Erste Änderung"].map((t) => text.indexOf(t));
  assert.ok(
    stellen.every((s) => s >= 0),
    text,
  );
  assert.deepEqual(
    [...stellen].sort((a, b) => a - b),
    stellen,
    "neueste zuerst, am selben Tag höhere MR zuerst",
  );
  assert.ok(text.indexOf("## 2026-03-04") < text.indexOf("## 2026-01-02"));
  assert.match(text, /Dritte Änderung \(MR !12, Ticket #7\)/);
});

test("die Reihenfolge der Eingabe ändert das Ergebnis nicht, ein zweiter Lauf ändert nichts", () => {
  const a = neuesRepo({ "changelog-daten.json": DATEN });
  const b = neuesRepo({
    "changelog-daten.json": JSON.stringify({ eintraege: JSON.parse(DATEN).eintraege.reverse() }),
  });

  brainCliJson(a, "aufbereiten");
  brainCliJson(b, "aufbereiten");

  assert.equal(lies(a, "CHANGELOG.md"), lies(b, "CHANGELOG.md"));
  assert.ok(!brainCliJson<string[]>(a, "aufbereiten").includes("CHANGELOG.md"));
});

test("pruefen meldet fehlenden und veralteten Changelog, nach aufbereiten ist er sauber", () => {
  const brain = neuesRepo({ "changelog-daten.json": DATEN });
  const befunde = () =>
    (JSON.parse(brainCli(brain, "pruefen").stdout) as { regel: string }[]).filter(
      (b) => b.regel === "changelog-aktuell",
    );

  assert.equal(befunde().length, 1, "fehlt");
  brainCliJson(brain, "aufbereiten");
  assert.equal(befunde().length, 0);
  schreibe(brain, {
    "changelog-daten.json": JSON.stringify({
      eintraege: [...JSON.parse(DATEN).eintraege, { mr: 13, ticket: 8, titel: "Neu", gemergt: "2026-04-01" }],
    }),
  });
  assert.equal(befunde().length, 1, "veraltet");
});

test("ohne Eingabedaten gibt es weder Changelog noch Befund", () => {
  const brain = neuesRepo();

  brainCliJson(brain, "aufbereiten");

  assert.equal(gibtEs(brain, "CHANGELOG.md"), false);
  assert.deepEqual(brainCliJson(brain, "pruefen"), []);
});

test("ungültige Eingabedaten brechen aufbereiten mit klarer Meldung ab", () => {
  const brain = neuesRepo({ "changelog-daten.json": '{"eintraege": [{"mr": "x"}]}' });

  const r = brainCli(brain, "aufbereiten");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /changelog-daten\.json/);
});

test("ausPullRequests sollte nur gemergte Pull Requests mit Ticket übernehmen", () => {
  const daten = ausPullRequests([
    { number: 30, title: "Regeln auf gh (#28)", body: "", mergedAt: "2026-12-14T10:00:00Z" },
    { number: 29, title: "Gate", body: "Closes #21\n", mergedAt: "2026-12-13T09:00:00Z" },
    { number: 28, title: "Ohne Ticket", body: "kein Bezug", mergedAt: "2026-12-12T09:00:00Z" },
    { number: 27, title: "Offen", body: "Closes #1", mergedAt: null },
    { number: 26, title: "Ohne Text", body: null, mergedAt: "2026-12-11T09:00:00Z" },
  ]);

  assert.deepEqual(daten, {
    eintraege: [
      { mr: 30, ticket: 28, titel: "Regeln auf gh", gemergt: "2026-12-14" },
      { mr: 29, ticket: 21, titel: "Gate", gemergt: "2026-12-13" },
    ],
  });
});

test("aus GitLab-Merge-Requests werden nur Engine-Änderungen mit Ticket übernommen", () => {
  const daten = ausMergeRequests([
    { iid: 474, title: "Beispiel-Instanz", description: "Closes #376\n", merged_at: "2026-12-11T01:04:06.536Z" },
    { iid: 473, title: "Portal (#375)", description: "", merged_at: "2026-12-10T22:00:00.000Z" },
    { iid: 300, title: "Fachinhalte ingestiert", description: "kein Ticket", merged_at: "2026-12-01T10:00:00.000Z" },
    { iid: 299, title: "Noch offen", description: "Closes #1", merged_at: null },
  ]);

  assert.deepEqual(daten, {
    eintraege: [
      { mr: 474, ticket: 376, titel: "Beispiel-Instanz", gemergt: "2026-12-11" },
      { mr: 473, ticket: 375, titel: "Portal", gemergt: "2026-12-10" },
    ],
  });
});

test("ausMergeRequests sollte den Ticketzusatz am Titelende entfernen, mit oder ohne Leerraum davor", () => {
  const daten = ausMergeRequests([
    { iid: 1, title: "Ohne Leerraum(#12)", description: "Closes #12", merged_at: "2026-01-02T00:00:00Z" },
    { iid: 2, title: "Mit Leerraum   (#13)  ", description: "Closes #13", merged_at: "2026-01-02T00:00:00Z" },
  ]);

  assert.deepEqual(
    daten.eintraege.map((e) => e.titel),
    ["Mit Leerraum", "Ohne Leerraum"],
  );
});

test("pruefen meldet eine nicht lesbare changelog-daten.json als Befund changelog-aktuell, statt abzustürzen", () => {
  const brain = neuesRepo({ "changelog-daten.json": "{ kein JSON" });

  const r = brainCli(brain, "pruefen");

  const befunde = JSON.parse(r.stdout) as { regel: string; meldung: string }[];
  assert.deepEqual(
    befunde.filter((b) => b.regel === "changelog-aktuell").map((b) => b.meldung),
    ["changelog-daten.json ist kein gültiges JSON"],
  );
});
