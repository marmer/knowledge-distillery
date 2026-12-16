// Zusammenfassung von Mutation Testing (ADR 0011, Ticket #45): Überlebende Mutanten und tote Einträge als Markdown.
import { test } from "node:test";
import assert from "node:assert/strict";
import { zusammenfassung, type Bericht } from "../src/mutation/zusammenfassung.ts";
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
