// ./brain mutation --plan / --zusammenfassen (ADR 0011, Ticket #45): Aufteilung der Positivliste in Shards und
// Zusammenführung der Stryker-Berichte aller Shards zu einer Zusammenfassung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { planeShards } from "../src/mutation/shards.ts";
import { zusammenfassung, zusammenfuehren, type Bericht } from "../src/mutation/zusammenfassung.ts";
import { planAus, zusammenfassenAus } from "../src/befehle/mutation.ts";
import type { Zuordnung } from "../src/mutation/zuordnung.ts";

test("planeShards: jede Quelle genau einmal, Größen gleichmäßig verteilt", () => {
  const quellen = [
    { datei: "a.ts", groesse: 100 },
    { datei: "b.ts", groesse: 90 },
    { datei: "c.ts", groesse: 10 },
    { datei: "d.ts", groesse: 10 },
  ];
  const shards = planeShards(quellen, 2);
  assert.deepEqual(shards, [
    ["a.ts", "d.ts"],
    ["b.ts", "c.ts"],
  ]);
});

test("planeShards: nie mehr Shards als Quellen, leere entfallen", () => {
  const shards = planeShards([{ datei: "a.ts", groesse: 1 }], 8);
  assert.deepEqual(shards, [["a.ts"]]);
});

test("planeShards: deterministisch bei gleichen Größen", () => {
  const quellen = ["x.ts", "y.ts", "z.ts"].map((datei) => ({ datei, groesse: 5 }));
  assert.deepEqual(planeShards(quellen, 3), planeShards([...quellen].reverse(), 3));
});

function bericht(dateien: Record<string, string[]>): Bericht {
  return {
    files: Object.fromEntries(
      Object.entries(dateien).map(([datei, status]) => [
        datei,
        {
          mutants: status.map((s, i) => ({
            id: String(i),
            mutatorName: "M",
            replacement: "r",
            status: s,
            location: { start: { line: i + 1, column: 1 } },
          })),
        },
      ]),
    ),
  };
}

test("zusammenfuehren: Berichte mehrerer Shards werden zu einem Bericht, Mutanten bleiben erhalten", () => {
  const gesamt = zusammenfuehren([
    bericht({ "llm-wiki/src/a.ts": ["Killed", "Survived"] }),
    bericht({ "llm-wiki/src/b.ts": ["NoCoverage"] }),
  ]);
  assert.deepEqual(Object.keys(gesamt.files).sort(), ["llm-wiki/src/a.ts", "llm-wiki/src/b.ts"]);
  assert.equal(gesamt.files["llm-wiki/src/a.ts"]?.mutants.length, 2);
});

const z: Zuordnung = {
  bereiche: ["src/a.ts", "src/b.ts"],
  zuordnung: { "src/a.ts": ["test/a.test.ts"], "src/b.ts": ["test/b.test.ts"] },
  ausgeschlossen: {},
};

test("Zusammenfassung über alle Shards: tote Einträge sind Mappings ohne Mutanten in allen Shards", () => {
  const gesamt = zusammenfuehren([bericht({ "llm-wiki/src/a.ts": ["Survived"] }), bericht({})]);
  const md = zusammenfassung(gesamt, z, { wochen: true });
  assert.match(md, /überlebt: 1/);
  assert.match(md, /### Tote Einträge \(0 Mutanten\)\n\n- llm-wiki\/src\/b\.ts/);
  assert.doesNotMatch(md, /- llm-wiki\/src\/a\.ts/);
});

test("planAus: Matrix mit Shard-Nummer und Dateien relativ zur Repo-Wurzel (llm-wiki/)", () => {
  const plan = planAus(z, 2, (pfad) => (pfad.endsWith("a.ts") ? 10 : 5));
  assert.deepEqual(plan, {
    matrix: [
      { nr: 1, dateien: ["llm-wiki/src/a.ts"] },
      { nr: 2, dateien: ["llm-wiki/src/b.ts"] },
    ],
  });
});

test("zusammenfassenAus: ohne einen einzigen Bericht bricht die Zusammenfassung ab", () => {
  assert.throws(() => zusammenfassenAus([], z), /Kein Bericht/);
});
