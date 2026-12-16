// Paralleles Arbeiten (Ticket #329): ein Protokolleintrag je Ingest (protokoll/<zeit>-<kürzel>.md),
// den ./brain aufbereiten zu content/log.md zusammenführt; doppelt vergebene Marken-Kennungen meldet
// ./brain pruefen, ./brain marken-umbenennen benennt eine um. Synthetische Dateien, nur über ./brain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { gibtEs, lies, neuesRepo, schreibe, brainCli } from "./hilfen.ts";

type Befund = { regel: string; datei: string; meldung: string };

function befunde(repo: string, regel: string): Befund[] {
  return (JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[]).filter((b) => b.regel === regel);
}

function seite(title: string, text = "Text."): string {
  return `---
type: fachbegriff
title: ${title}
description: Beschreibung von ${title}
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${text}
`;
}

/** Stellt sicher, dass die Zeilen in dieser Reihenfolge im Text stehen. */
function inReihenfolge(text: string, zeilen: string[]): void {
  const stellen = zeilen.map((z) => text.indexOf(z));
  assert.ok(
    stellen.every((s) => s >= 0),
    text,
  );
  assert.deepEqual(
    [...stellen].sort((a, b) => a - b),
    stellen,
    text,
  );
}

test("protokoll legt einen eigenen Eintrag an, aufbereiten führt ihn in log.md ein", () => {
  const repo = neuesRepo();

  const p = brainCli(repo, "protokoll", "Ingest", "quelle-a:", "neu");
  assert.equal(p.code, 0, p.stderr);

  const dateien = readdirSync(join(repo, "protokoll"));
  assert.equal(dateien.length, 1);
  assert.match(dateien[0], /^\d{4}-\d\d-\d\dT\d{6}Z-[0-9a-f]{4}\.md$/);
  assert.equal(lies(repo, `protokoll/${dateien[0]}`), "Ingest quelle-a: neu\n");

  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const log = lies(repo, "content/log.md");
  assert.match(log, /^title: Log$/m);
  assert.match(log, /^## \d{4}-\d\d-\d\d$/m);
  assert.match(log, /^- Ingest quelle-a: neu$/m);
  assert.equal(brainCli(repo, "pruefen").code, 0);
});

test("zwei parallele Einträge ergeben ohne Konflikt ein gemeinsames log.md, neueste zuerst", () => {
  // Zwei Sessions haben je eine neue Datei angelegt; Git führt sie ohne Konflikt zusammen.
  const repo = neuesRepo({
    "protokoll/2026-03-02T101500Z-aaaa.md": "Session A: Kapitel 3.\n",
    "protokoll/2026-03-02T093000Z-bbbb.md": "Session B: Kapitel 5.\n",
    "protokoll/2026-03-01T230000Z-cccc.md": "Vortag.\n",
  });

  brainCli(repo, "aufbereiten");

  inReihenfolge(lies(repo, "content/log.md"), [
    "## 2026-03-02",
    "- Session A: Kapitel 3.",
    "- Session B: Kapitel 5.",
    "## 2026-03-01",
    "- Vortag.",
  ]);
  assert.equal(brainCli(repo, "pruefen").code, 0);
});

test("mehrzeilige Einträge bleiben ein Listenelement", () => {
  const repo = neuesRepo({ "protokoll/2026-03-02T101500Z-aaaa.md": "Erste Zeile.\nZweite Zeile.\n" });

  brainCli(repo, "aufbereiten");

  assert.match(lies(repo, "content/log.md"), /^- Erste Zeile\.\n {2}Zweite Zeile\.$/m);
});

test("ein bestehendes log.md wird übernommen, gleiche Reihenfolge, danach stabil", () => {
  const alt = `---
title: Log
description: Chronologisches Protokoll
---

## 2026-02-02

- Neuer Eintrag mit **Fett**.
- Mittlerer Eintrag
  mit zweiter Zeile.

## 2026-02-01

- Ältester Eintrag.
`;
  const repo = neuesRepo({ "content/log.md": alt });

  brainCli(repo, "aufbereiten");

  inReihenfolge(lies(repo, "content/log.md"), [
    "## 2026-02-02",
    "- Neuer Eintrag mit **Fett**.",
    "- Mittlerer Eintrag\n  mit zweiter Zeile.",
    "## 2026-02-01",
    "- Ältester Eintrag.",
  ]);
  assert.equal(readdirSync(join(repo, "protokoll")).length, 3);

  // Ein neuer Eintrag kommt oben unter seinem Tag dazu; die übernommenen bleiben.
  brainCli(repo, "protokoll", "Heute");
  brainCli(repo, "aufbereiten");
  const danach = lies(repo, "content/log.md");
  assert.ok(danach.indexOf("- Heute") < danach.indexOf("## 2026-02-02"));
  assert.ok(danach.includes("- Ältester Eintrag."));
  assert.equal(readdirSync(join(repo, "protokoll")).length, 4);

  brainCli(repo, "aufbereiten");
  assert.equal(lies(repo, "content/log.md"), danach);
});

test("pruefen meldet ein log.md, das zu den Einträgen nicht passt", () => {
  const repo = neuesRepo({ "protokoll/2026-03-02T101500Z-aaaa.md": "A.\n" });
  brainCli(repo, "aufbereiten");
  assert.deepEqual(befunde(repo, "log-aktuell"), []);

  schreibe(repo, { "protokoll/2026-03-02T111500Z-bbbb.md": "B.\n" });

  const b = befunde(repo, "log-aktuell");
  assert.equal(b.length, 1);
  assert.equal(b[0].datei, "content/log.md");
  assert.match(b[0].meldung, /aufbereiten/);

  brainCli(repo, "aufbereiten");
  assert.deepEqual(befunde(repo, "log-aktuell"), []);
});

test("ohne Einträge und ohne log.md bleibt es still", () => {
  const repo = neuesRepo({ "content/a.md": seite("A") });
  brainCli(repo, "aufbereiten");
  assert.equal(gibtEs(repo, "content/log.md"), false);
  assert.deepEqual(befunde(repo, "log-aktuell"), []);
});

function marke(kennung: string, titel: string): string {
  return `Aussage.\n\n> [!widerspruch] ${kennung} Widerspruch: ${titel}\n> Eine Seite.\n\nSiehe ${kennung}.`;
}

test("doppelt vergebene Kennung wird gemeldet, marken-umbenennen vergibt eine neue und passt die Seite an", () => {
  // Zwei Sessions haben beide W-1 vergeben (unterschiedliche Marken).
  const repo = neuesRepo({
    "content/a.md": seite("A", marke("W-1", "Anzahl")),
    "content/b.md": seite("B", marke("W-1", "Datum")),
  });
  brainCli(repo, "aufbereiten");
  assert.equal(befunde(repo, "marken-kennung").length, 1);
  assert.match(befunde(repo, "marken-kennung")[0].meldung, /marken-umbenennen/);

  const r = brainCli(repo, "marken-umbenennen", "W-1", "content/b.md");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { alt: "W-1", neu: "W-2", seite: "content/b.md" });
  const b = lies(repo, "content/b.md");
  assert.match(b, /\[!widerspruch\] W-2 Widerspruch: Datum/);
  assert.match(b, /Siehe W-2\./);
  assert.doesNotMatch(b, /W-1/);
  assert.match(lies(repo, "content/a.md"), /\[!widerspruch\] W-1 Widerspruch: Anzahl/);

  brainCli(repo, "aufbereiten");
  assert.deepEqual(befunde(repo, "marken-kennung"), []);
  const korb = lies(repo, "content/pruefkorb.md");
  assert.match(korb, /W-1 – Anzahl/);
  assert.match(korb, /W-2 – Datum/);
  assert.equal(brainCli(repo, "pruefen").code, 0);

  // Die neue Nummer wird nicht wieder vergeben.
  assert.equal(brainCli(repo, "marken-kennung", "widerspruch").stdout.trim(), "W-3");
});

test("marken-umbenennen: falsche Aufrufe → Abbruch, nichts geändert", () => {
  const repo = neuesRepo({ "content/a.md": seite("A", marke("W-1", "Anzahl")) });
  const vorher = lies(repo, "content/a.md");

  for (const argumente of [
    ["marken-umbenennen"],
    ["marken-umbenennen", "W-1"],
    ["marken-umbenennen", "X-1", "content/a.md"],
    ["marken-umbenennen", "W-9", "content/a.md"], // Kennung steht nicht auf der Seite
    ["marken-umbenennen", "W-1", "content/fehlt.md"],
  ]) {
    const r = brainCli(repo, ...argumente);
    assert.notEqual(r.code, 0, argumente.join(" "));
  }
  assert.equal(lies(repo, "content/a.md"), vorher);
});

test("ein altes log.md mit Überschriften zwischen den Einträgen übernimmt nur die Listenpunkte", () => {
  const alt = `---
title: Log
description: Chronologisches Protokoll
---

## 2026-02-01

### Nebenbei

- Einziger Eintrag.
`;
  const repo = neuesRepo({ "content/log.md": alt });

  brainCli(repo, "aufbereiten");

  assert.deepEqual(readdirSync(join(repo, "protokoll")), ["2026-02-01T000000Z-alt-001.md"]);
  assert.equal(lies(repo, "protokoll/2026-02-01T000000Z-alt-001.md"), "Einziger Eintrag.\n");
});

test("ein altes log.md übernimmt einen Eintrag nicht neu, wenn seine Datei schon existiert", () => {
  const alt = `---
title: Log
description: Chronologisches Protokoll
---

## 2026-02-01

- Alt.
`;
  const repo = neuesRepo({
    "content/log.md": alt,
    "protokoll/2026-02-01T000000Z-alt-001.md": "Vorhanden.\n",
  });

  brainCli(repo, "aufbereiten");

  assert.equal(lies(repo, "protokoll/2026-02-01T000000Z-alt-001.md"), "Vorhanden.\n");
  assert.equal(readdirSync(join(repo, "protokoll")).length, 1);
  assert.match(lies(repo, "content/log.md"), /^- Vorhanden\.$/m);
});
