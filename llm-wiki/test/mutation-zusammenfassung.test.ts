// Zusammenfassung von Mutation Testing (ADR 0011, Ticket #45): Überlebende Mutanten und tote Einträge als Markdown.
import { test } from "node:test";
import assert from "node:assert/strict";
import { messungen, zusammenfassung, type Bericht } from "../src/mutation/zusammenfassung.ts";
import { parseLaufzeiten } from "../src/mutation/laufzeit.ts";
import type { Zuordnung } from "../src/mutation/zuordnung.ts";

const zuordnung: Zuordnung = {
  bereiche: ["src/wiki"],
  zuordnung: { "src/wiki/zeit.ts": ["test/zeit.test.ts"], "src/wiki/tot.ts": ["test/tot.test.ts"] },
  ausgeschlossen: {},
};

function mutant(id: string, status: string, zeile: number, mutator = "EqualityOperator", ersetzung = "!==") {
  return {
    id,
    mutatorName: mutator,
    replacement: ersetzung,
    status,
    location: { start: { line: zeile, column: 3 }, end: { line: zeile, column: 9 } },
  };
}

const bericht: Bericht = {
  files: {
    "llm-wiki/src/wiki/zeit.ts": {
      mutants: [
        mutant("1", "Killed", 4),
        mutant("2", "Survived", 7, "ConditionalExpression", "true"),
        mutant("3", "NoCoverage", 9, "BlockStatement", "{}"),
        mutant("4", "Timeout", 2),
      ],
    },
    "llm-wiki/src/wiki/tot.ts": { mutants: [] },
  },
};

test("Überlebende (Survived und NoCoverage) stehen mit Datei, Zeile und Mutation in der Tabelle", () => {
  const md = zusammenfassung(bericht, zuordnung, { wochen: false });
  assert.match(md, /Mutanten: 4, überlebt: 2\./);
  assert.match(md, /\| llm-wiki\/src\/wiki\/zeit\.ts \| 7 \| ConditionalExpression \| `true` \|/);
  assert.match(md, /\| llm-wiki\/src\/wiki\/zeit\.ts \| 9 \| BlockStatement \| `\{\}` \|/);
  assert.doesNotMatch(md, /\| 4 \|/);
});

test("Ersetzungen mit | oder Zeilenumbruch bleiben in einer Tabellenzeile", () => {
  const b: Bericht = {
    files: { "llm-wiki/src/wiki/zeit.ts": { mutants: [mutant("5", "Survived", 1, "LogicalOperator", "a || b\nc")] } },
  };
  const md = zusammenfassung(b, zuordnung, { wochen: false });
  assert.ok(md.includes("`a \\|\\| b c`"));
});

test("Ohne Wochenlauf keine Liste toter Einträge; mit Wochenlauf jeder Eintrag ohne Mutanten", () => {
  assert.doesNotMatch(zusammenfassung(bericht, zuordnung, { wochen: false }), /Tote Einträge/);
  const md = zusammenfassung(bericht, zuordnung, { wochen: true });
  assert.match(md, /### Tote Einträge \(0 Mutanten\)\n\n- llm-wiki\/src\/wiki\/tot\.ts/);
  assert.doesNotMatch(md, /- llm-wiki\/src\/wiki\/zeit\.ts/);
});

test("Ein Eintrag, der im Bericht fehlt, gilt im Wochenlauf als tot", () => {
  const md = zusammenfassung({ files: {} }, zuordnung, { wochen: true });
  assert.match(md, /- llm-wiki\/src\/wiki\/zeit\.ts/);
  assert.match(md, /- llm-wiki\/src\/wiki\/tot\.ts/);
});

test("Ohne Überlebende ein klarer Satz statt einer leeren Tabelle", () => {
  const b: Bericht = { files: { "llm-wiki/src/wiki/zeit.ts": { mutants: [mutant("6", "Killed", 1)] } } };
  assert.match(zusammenfassung(b, zuordnung, { wochen: false }), /Keine überlebenden Mutanten/);
});

test("Ignorierte Mutanten (ausgeschlossene Mutatoren) zählen nicht: nur Ignored gilt als tot", () => {
  const ignoriert = { ...mutant("7", "Ignored", 1, "StringLiteral", '""'), statusReason: "excluded" };
  const b: Bericht = { files: { "llm-wiki/src/wiki/tot.ts": { mutants: [ignoriert] } } };
  const md = zusammenfassung(b, zuordnung, { wochen: true });
  assert.match(md, /Mutanten: 0, überlebt: 0\./);
  assert.match(md, /- llm-wiki\/src\/wiki\/tot\.ts/);
});

test("Ein Backslash in der Ersetzung wird maskiert, damit die Zelle nicht aufbricht", () => {
  const b: Bericht = {
    files: { "llm-wiki/src/wiki/zeit.ts": { mutants: [mutant("8", "Survived", 1, "StringLiteral", "a\\|b")] } },
  };
  const md = zusammenfassung(b, zuordnung, { wochen: false });
  assert.ok(md.includes("`a\\\\\\|b`"), md);
});

test("Sperrklinke: Befunde stehen als eigener Abschnitt mit Basis und aktuellem Stand", () => {
  const befunde = [
    { datei: "src/wiki/zeit.ts", basis: { gewertet: 30, erkannt: 24 }, aktuell: { gewertet: 30, erkannt: 23 } },
  ];
  const md = zusammenfassung(bericht, zuordnung, { wochen: false, befunde });
  assert.match(md, /### Score unter der letzten Messung/);
  assert.match(md, /- src\/wiki\/zeit\.ts: 80,0 % \(24 von 30 erkannt\) → 76,7 % \(23 von 30 erkannt\)/);
});

test("Sperrklinke: ohne Befunde ein klarer Satz; ohne Basis der Hinweis, dass nicht verglichen wurde; ohne Vergleich kein Abschnitt", () => {
  assert.match(
    zusammenfassung(bericht, zuordnung, { wochen: false, befunde: [] }),
    /Kein Score unter der letzten Messung/,
  );
  assert.match(zusammenfassung(bericht, zuordnung, { wochen: false, befunde: null }), /Kein Vergleich: keine Basis/);
  assert.doesNotMatch(zusammenfassung(bericht, zuordnung, { wochen: false }), /letzten Messung/);
});

test("messungen: je Datei gewertet und erkannt; Ignorierte zählen nicht", () => {
  const b: Bericht = {
    files: {
      "llm-wiki/src/wiki/zeit.ts": {
        mutants: [
          mutant("9", "Killed", 1),
          mutant("10", "Survived", 2),
          mutant("11", "Ignored", 3, "StringLiteral", '""'),
        ],
      },
    },
  };
  assert.deepEqual(messungen(b), { "src/wiki/zeit.ts": { gewertet: 2, erkannt: 1 } });
});

test("zusammenfassung sollte eine Datei mit Zeitlimit nicht als toten Eintrag melden", () => {
  const laufzeiten = parseLaufzeiten("src/wiki/tot.ts\t1800\tzeitlimit\t124\n");

  const md = zusammenfassung({ files: {} }, zuordnung, { wochen: true, laufzeiten });

  assert.doesNotMatch(md, /- llm-wiki\/src\/wiki\/tot\.ts/);
  assert.match(md, /- llm-wiki\/src\/wiki\/zeit\.ts/);
  assert.match(md, /- src\/wiki\/tot\.ts: Zeitlimit überschritten/);
});

test("zusammenfassung sollte mit Laufzeiten den Abschnitt je Datei anhängen, ohne Laufzeiten keinen", () => {
  const laufzeiten = parseLaufzeiten("src/wiki/zeit.ts\t600\tok\t0\n");

  assert.match(zusammenfassung(bericht, zuordnung, { wochen: false, laufzeiten }), /### Laufzeit je Datei/);
  assert.doesNotMatch(zusammenfassung(bericht, zuordnung, { wochen: false }), /Laufzeit je Datei/);
});
