// ./brain mutation --plan / --zusammenfassen (ADR 0011, Ticket #45): Aufteilung der Positivliste in Shards und
// Zusammenführung der Stryker-Berichte aller Shards zu einer Zusammenfassung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Abbruch } from "../src/abbruch.ts";
import { mutation, type Umgebung } from "../src/befehle/mutation.ts";
import { planeShards } from "../src/mutation/shards.ts";
import { zusammenfassung, zusammenfuehren, type Bericht } from "../src/mutation/zusammenfassung.ts";
import { planAus, planAusDateien, zusammenfassenAus } from "../src/befehle/mutation.ts";
import type { Zuordnung } from "../src/mutation/zuordnung.ts";

test("planeShards: jede Quelle genau einmal, Gewichte gleichmäßig verteilt", () => {
  const quellen = [
    { datei: "a.ts", gewicht: 100 },
    { datei: "b.ts", gewicht: 90 },
    { datei: "c.ts", gewicht: 10 },
    { datei: "d.ts", gewicht: 10 },
  ];
  const shards = planeShards(quellen, 2);
  assert.deepEqual(shards, [
    ["a.ts", "d.ts"],
    ["b.ts", "c.ts"],
  ]);
});

test("planeShards: nie mehr Shards als Quellen, leere entfallen", () => {
  const shards = planeShards([{ datei: "a.ts", gewicht: 1 }], 8);
  assert.deepEqual(shards, [["a.ts"]]);
});

test("planeShards: deterministisch bei gleichen Gewichten", () => {
  const quellen = ["x.ts", "y.ts", "z.ts"].map((datei) => ({ datei, gewicht: 5 }));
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

test("planAusDateien: je gewählter Datei ein Matrix-Eintrag, Trennung kommagetrennt oder zeilenweise", () => {
  const plan = planAusDateien(z, "src/a.ts,\nsrc/b.ts\n");
  assert.deepEqual(plan, {
    matrix: [
      { nr: 1, dateien: ["llm-wiki/src/a.ts"] },
      { nr: 2, dateien: ["llm-wiki/src/b.ts"] },
    ],
  });
});

test("planAusDateien: doppelte Nennungen ergeben nur einen Eintrag", () => {
  const plan = planAusDateien(z, "src/a.ts, src/a.ts");
  assert.deepEqual(plan, { matrix: [{ nr: 1, dateien: ["llm-wiki/src/a.ts"] }] });
});

test("planAusDateien: eine Datei außerhalb der Positivliste bricht ab, auch wenn andere stimmen", () => {
  assert.throws(() => planAusDateien(z, "src/a.ts,src/fehlt.ts"), /Nicht in der Positivliste.*src\/fehlt\.ts/);
});

test("planAusDateien: Pfade mit Dateisystem-Sprüngen oder Shell-Zeichen sind keine Positivliste", () => {
  for (const eingabe of ["../etc/passwd", "src/a.ts;rm -rf /", "$(id)", "/src/a.ts", "src/a.ts\u0000"]) {
    assert.throws(() => planAusDateien(z, eingabe), Abbruch, eingabe);
  }
});

test("planAusDateien: leere Eingabe bricht ab, statt ohne Dateien zu planen", () => {
  assert.throws(() => planAusDateien(z, " , \n"), Abbruch);
});

test("zusammenfassenAus gezielt: nur die gemessenen Dateien, keine toten Einträge für die übrige Positivliste", () => {
  const md = zusammenfassenAus([bericht({ "llm-wiki/src/a.ts": ["Survived"] })], z, { wochen: false });

  assert.match(md, /überlebt: 1/);
  assert.doesNotMatch(md, /Tote Einträge/);
});

test("zusammenfassenAus: ohne einen einzigen Bericht bricht die Zusammenfassung ab", () => {
  assert.throws(() => zusammenfassenAus([], z), /Kein Bericht/);
});

const echteZuordnung: Zuordnung = JSON.parse(
  readFileSync(new URL("../test-stryker-mapping.json", import.meta.url), "utf8"),
);

function umgebungMit(ausgabe: string): Umgebung {
  return {
    ausgabe,
    starten: () => {
      throw new Error("Stryker darf hier nicht starten");
    },
    lesen: (pfad) => readFileSync(pfad, "utf8"),
  };
}

test("--plan: schreibt die Verteilung der echten Positivliste, jede Datei genau einmal", () => {
  const ausgabe = mkdtempSync(join(tmpdir(), "plan-"));
  assert.equal(mutation("", ["--plan", "3"], umgebungMit(ausgabe)), 0);

  const plan = JSON.parse(readFileSync(join(ausgabe, "plan.json"), "utf8")) as {
    matrix: { nr: number; dateien: string[] }[];
  };
  const alle = plan.matrix.flatMap((shard) => shard.dateien).sort();
  assert.deepEqual(
    alle,
    Object.keys(echteZuordnung.zuordnung)
      .map((d) => `llm-wiki/${d}`)
      .sort(),
  );
  assert.ok(plan.matrix.length <= 3);
});

test("--plan ohne gültige Anzahl bricht ab", () => {
  assert.throws(() => mutation("", ["--plan", "0"], umgebungMit(mkdtempSync(join(tmpdir(), "plan-")))), Abbruch);
});

test("--zusammenfassen: liest die mutation.json aller Shards und schreibt die Zusammenfassung", () => {
  const ordner = mkdtempSync(join(tmpdir(), "shards-"));
  mkdirSync(join(ordner, "mutation-shard-1"));
  const bericht: Bericht = {
    files: {
      "llm-wiki/src/wiki/zeit.ts": {
        mutants: [
          {
            id: "1",
            mutatorName: "M",
            replacement: "r",
            status: "Survived",
            location: { start: { line: 3, column: 1 } },
          },
        ],
      },
    },
  };
  writeFileSync(join(ordner, "mutation-shard-1", "mutation.json"), JSON.stringify(bericht));
  const ausgabe = mkdtempSync(join(tmpdir(), "zusammen-"));

  assert.equal(mutation("", ["--zusammenfassen", ordner], umgebungMit(ausgabe)), 0);
  const md = readFileSync(join(ausgabe, "zusammenfassung.md"), "utf8");
  assert.match(md, /überlebt: 1/);
  assert.match(md, /Tote Einträge/);
});

test("--zusammenfassen ohne einen Bericht bricht ab", () => {
  const ordner = mkdtempSync(join(tmpdir(), "leer-"));
  assert.throws(() => mutation("", ["--zusammenfassen", ordner], umgebungMit(ordner)), /Kein Bericht/);
});
