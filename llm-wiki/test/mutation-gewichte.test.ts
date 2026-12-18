// Gewichte je Datei für die Shard-Verteilung (ADR 0011, Ticket #169): Laufzeiten eines vollen Laufs werden zu
// llm-wiki/mutation-gewichte.json, die Verteilung liest nur diese Datei (stabil bis zu einem Commit).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Abbruch } from "../src/abbruch.ts";
import { gewichteAus, gewichtFuer, parseGewichte, STANDARD_SEKUNDEN } from "../src/mutation/gewichte.ts";
import { parseLaufzeiten } from "../src/mutation/laufzeit.ts";
import { mutation, planAus, type Umgebung } from "../src/befehle/mutation.ts";
import type { Zuordnung } from "../src/mutation/zuordnung.ts";

const json = (inhalt: unknown) => JSON.stringify(inhalt);

test("parseGewichte liest den Standardwert und die Sekunden je Datei", () => {
  const g = parseGewichte(json({ standard: 600, dateien: { "src/a.ts": 1128 } }));

  assert.deepEqual(g, { standard: 600, dateien: { "src/a.ts": 1128 } });
});

test("parseGewichte bricht ab, statt mit kaputten Werten zu planen", () => {
  const kaputt = [
    { dateien: {} },
    { standard: -1, dateien: {} },
    { standard: 600 },
    { standard: 600, dateien: { "src/a.ts": "viel" } },
    { standard: 600, dateien: { "src/a.ts": 0 } },
    { standard: 600, dateien: { "src/a.ts": 1.5 } },
  ];
  for (const inhalt of kaputt) {
    assert.throws(() => parseGewichte(json(inhalt)), Abbruch, json(inhalt));
  }
  assert.throws(() => parseGewichte("kein json"), Abbruch);
});

test("gewichtFuer nimmt den Messwert, sonst den Standardwert für Dateien ohne Messung", () => {
  const g = { standard: 600, dateien: { "src/a.ts": 1128 } };

  assert.equal(gewichtFuer(g, "src/a.ts"), 1128);
  assert.equal(gewichtFuer(g, "src/neu.ts"), 600);
});

test("gewichteAus übernimmt Sekunden aus ok- und zeitlimit-Zeilen, Abbrüche zählen nicht als Messung", () => {
  const laufzeiten = parseLaufzeiten(
    ["src/a.ts\t1128\tok\t0", "src/hang.ts\t1800\tzeitlimit\t124", "src/kaputt.ts\t3\tfehler\t1", ""].join("\n"),
  );

  const g = gewichteAus(laufzeiten);

  assert.equal(g.standard, STANDARD_SEKUNDEN);
  assert.deepEqual(g.dateien, { "src/a.ts": 1128, "src/hang.ts": 1800 });
});

test("gewichteAus nimmt bei mehreren Zeilen derselben Datei die längste (konservativ)", () => {
  const laufzeiten = parseLaufzeiten("src/a.ts\t300\tok\t0\nsrc/a.ts\t900\tok\t0\n");

  assert.deepEqual(gewichteAus(laufzeiten).dateien, { "src/a.ts": 900 });
});

const z: Zuordnung = {
  bereiche: ["src/a.ts", "src/b.ts", "src/c.ts", "src/d.ts"],
  zuordnung: {
    "src/a.ts": ["test/a.test.ts"],
    "src/b.ts": ["test/b.test.ts"],
    "src/c.ts": ["test/c.test.ts"],
    "src/d.ts": ["test/d.test.ts"],
  },
  ausgeschlossen: {},
};

test("planAus verteilt nach Gewicht: die zwei schwersten Dateien landen in verschiedenen Shards", () => {
  const g = { standard: 600, dateien: { "src/a.ts": 1500, "src/b.ts": 1400, "src/c.ts": 100, "src/d.ts": 100 } };

  const plan = planAus(z, 2, (pfad) => gewichtFuer(g, pfad));

  const shardVon = (datei: string) => plan.matrix.findIndex((s) => s.dateien.includes(`llm-wiki/${datei}`));
  assert.notEqual(shardVon("src/a.ts"), shardVon("src/b.ts"));
});

test("planAus: Dateien ohne Messwert bekommen den Standardwert und bleiben verteilt", () => {
  const g = { standard: 600, dateien: { "src/a.ts": 1800 } };

  const plan = planAus(z, 4, (pfad) => gewichtFuer(g, pfad));

  assert.equal(plan.matrix.length, 4);
  assert.equal(plan.matrix.flatMap((s) => s.dateien).length, 4);
});

function umgebungMit(ausgabe: string, gewichte?: string): Umgebung {
  return {
    ausgabe,
    starten: () => {
      throw new Error("Stryker darf hier nicht starten");
    },
    lesen: (pfad) => readFileSync(pfad, "utf8"),
    gewichte,
  };
}

test("--plan liest die Gewichte aus der Datei: die schwerste Datei steht allein im Shard", () => {
  const ordner = mkdtempSync(join(tmpdir(), "gewichte-"));
  const gewichte = join(ordner, "mutation-gewichte.json");
  writeFileSync(gewichte, JSON.stringify({ standard: 600, dateien: { "src/pruefen/regel.ts": 30000 } }));
  const ausgabe = mkdtempSync(join(tmpdir(), "plan-"));

  assert.equal(mutation("", ["--plan", "2"], umgebungMit(ausgabe, gewichte)), 0);

  const plan = JSON.parse(readFileSync(join(ausgabe, "plan.json"), "utf8")) as {
    matrix: { dateien: string[] }[];
  };
  const shardMit = plan.matrix.find((s) => s.dateien.includes("llm-wiki/src/pruefen/regel.ts"));
  assert.deepEqual(shardMit?.dateien, ["llm-wiki/src/pruefen/regel.ts"]);
});

test("--plan ohne lesbare Gewichte-Datei bricht ab, statt nach Dateigröße zu verteilen", () => {
  const ausgabe = mkdtempSync(join(tmpdir(), "plan-"));
  assert.throws(
    () => mutation("", ["--plan", "2"], umgebungMit(ausgabe, join(ausgabe, "fehlt.json"))),
    /Gewichte nicht lesbar/,
  );
});

test("--zusammenfassen im vollen Lauf schreibt gewichte.json aus den Laufzeiten der Shards", () => {
  const ordner = mkdtempSync(join(tmpdir(), "shards-"));
  mkdirSync(join(ordner, "mutation-shard-1"));
  writeFileSync(join(ordner, "mutation-shard-1", "mutation.json"), JSON.stringify({ files: {} }));
  writeFileSync(join(ordner, "mutation-shard-1", "laufzeit.tsv"), "src/a.ts\t1128\tok\t0\n");
  const ausgabe = mkdtempSync(join(tmpdir(), "zusammen-"));

  assert.equal(mutation("", ["--zusammenfassen", ordner], umgebungMit(ausgabe)), 0);

  const gewichte = parseGewichte(readFileSync(join(ausgabe, "gewichte.json"), "utf8"));
  assert.deepEqual(gewichte.dateien, { "src/a.ts": 1128 });
});

test("--zusammenfassen gezielt oder inkrementell schreibt keine gewichte.json", () => {
  const ordner = mkdtempSync(join(tmpdir(), "shards-"));
  mkdirSync(join(ordner, "mutation-shard-1"));
  writeFileSync(join(ordner, "mutation-shard-1", "mutation.json"), JSON.stringify({ files: {} }));
  writeFileSync(join(ordner, "mutation-shard-1", "laufzeit.tsv"), "src/a.ts\t1128\tok\t0\n");
  for (const flag of ["--gezielt", "--inkrementell"]) {
    const ausgabe = mkdtempSync(join(tmpdir(), "zusammen-"));
    assert.equal(mutation("", ["--zusammenfassen", ordner, flag], umgebungMit(ausgabe)), 0);
    assert.throws(() => readFileSync(join(ausgabe, "gewichte.json"), "utf8"), /ENOENT/, flag);
  }
});

test("--zusammenfassen im vollen Lauf ohne Laufzeiten (alte Artefakte) schreibt keine gewichte.json", () => {
  const ordner = mkdtempSync(join(tmpdir(), "shards-"));
  mkdirSync(join(ordner, "mutation-shard-1"));
  writeFileSync(join(ordner, "mutation-shard-1", "mutation.json"), JSON.stringify({ files: {} }));
  const ausgabe = mkdtempSync(join(tmpdir(), "zusammen-"));

  assert.equal(mutation("", ["--zusammenfassen", ordner], umgebungMit(ausgabe)), 0);
  assert.throws(() => readFileSync(join(ausgabe, "gewichte.json"), "utf8"), /ENOENT/);
});

const echteZuordnung: Zuordnung = JSON.parse(
  readFileSync(new URL("../test-stryker-mapping.json", import.meta.url), "utf8"),
);
const echteGewichte = parseGewichte(readFileSync(new URL("../mutation-gewichte.json", import.meta.url), "utf8"));

test("mutation-gewichte.json: nur Dateien der Positivliste, keine toten Einträge", () => {
  const tote = Object.keys(echteGewichte.dateien).filter((d) => !Object.hasOwn(echteZuordnung.zuordnung, d));

  assert.deepEqual(tote, []);
});

test("Verteilung der echten Positivliste auf 8 Shards: kein Shard rechnerisch über 60 Minuten (Ticket #169)", () => {
  const plan = planAus(echteZuordnung, 8, (datei) => gewichtFuer(echteGewichte, datei));

  const summen = plan.matrix.map((shard) =>
    shard.dateien.reduce((summe, d) => summe + gewichtFuer(echteGewichte, d.replace("llm-wiki/", "")), 0),
  );
  assert.equal(plan.matrix.flatMap((s) => s.dateien).length, Object.keys(echteZuordnung.zuordnung).length);
  assert.ok(Math.max(...summen) <= 60 * 60, `größter Shard ${Math.max(...summen)} s`);
});
