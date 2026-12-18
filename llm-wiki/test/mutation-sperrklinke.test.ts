// Sperrklinke für Mutation Testing (ADR 0011, Ticket #120): der Score je Datei darf gegenüber der letzten Messung
// auf main nicht sinken. Zunächst nur Warnung; Dateien mit wenigen Mutanten sind ausgenommen (Rauschen).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Abbruch } from "../src/abbruch.ts";
import {
  basisDatei,
  MINDEST_MUTANTEN,
  parseBasis,
  prozent,
  sperrklinke,
  warnZeilen,
  type Basis,
} from "../src/mutation/sperrklinke.ts";
import { messungen, type Bericht } from "../src/mutation/zusammenfassung.ts";

/** Ein Bericht mit je Datei (relativ zu llm-wiki/) einer Liste von Stryker-Status. */
function berichtMit(eintraege: Record<string, string[]>): Bericht {
  const files: Bericht["files"] = {};
  for (const [datei, status] of Object.entries(eintraege)) {
    files[`llm-wiki/${datei}`] = {
      mutants: status.map((s, i) => ({
        id: `${datei}#${i}`,
        mutatorName: "EqualityOperator",
        replacement: "!==",
        status: s,
        location: { start: { line: i + 1, column: 1 } },
      })),
    };
  }
  return { files };
}

/** `n` Mutanten, davon `erkannt` getötet, der Rest überlebt. */
function serie(n: number, erkannt: number): string[] {
  return [...Array<string>(erkannt).fill("Killed"), ...Array<string>(n - erkannt).fill("Survived")];
}

test("messungen: gewertet ohne Ignorierte, erkannt ohne überlebte (Survived und NoCoverage); nur llm-wiki/-Dateien", () => {
  const bericht: Bericht = {
    files: {
      ...berichtMit({ "src/a.ts": [...serie(10, 7), "Ignored"], "src/b.ts": ["NoCoverage", "Timeout"] }).files,
      "anderes/x.ts": {
        mutants: [
          {
            id: "x",
            mutatorName: "M",
            replacement: "r",
            status: "Killed",
            location: { start: { line: 1, column: 1 } },
          },
        ],
      },
    },
  };
  assert.deepEqual(messungen(bericht), {
    "src/a.ts": { gewertet: 10, erkannt: 7 },
    "src/b.ts": { gewertet: 2, erkannt: 1 },
  });
});

test("Score gesunken: die Datei ist ein Befund mit Basis und aktuellem Stand", () => {
  const befunde = sperrklinke(
    { "src/a.ts": { gewertet: 30, erkannt: 24 } },
    { "src/a.ts": { gewertet: 30, erkannt: 23 } },
  );
  assert.deepEqual(befunde, [
    { datei: "src/a.ts", basis: { gewertet: 30, erkannt: 24 }, aktuell: { gewertet: 30, erkannt: 23 } },
  ]);
});

test("Score gleich oder gestiegen: kein Befund", () => {
  const basis = { "src/a.ts": { gewertet: 30, erkannt: 24 } };
  assert.deepEqual(sperrklinke(basis, { "src/a.ts": { gewertet: 30, erkannt: 24 } }), []);
  assert.deepEqual(sperrklinke(basis, { "src/a.ts": { gewertet: 30, erkannt: 29 } }), []);
});

test("Vergleich ohne Rundung: die kleinste Senkung zählt, auch unter einem Zehntelprozent", () => {
  // 299/300 = 99,667 %, 300/301 = 99,668 % (kein Befund), 299/301 = 99,335 % (Befund)
  const basis = { "src/a.ts": { gewertet: 300, erkannt: 299 } };
  assert.deepEqual(sperrklinke(basis, { "src/a.ts": { gewertet: 301, erkannt: 300 } }), []);
  assert.equal(sperrklinke(basis, { "src/a.ts": { gewertet: 301, erkannt: 299 } }).length, 1);
});

test("Rauschen: Dateien mit weniger als der Mindestzahl gewerteter Mutanten werden nicht verglichen", () => {
  assert.equal(MINDEST_MUTANTEN, 30);
  const wenige = MINDEST_MUTANTEN - 1;
  assert.deepEqual(
    sperrklinke(
      { "src/a.ts": { gewertet: wenige, erkannt: wenige } },
      { "src/a.ts": { gewertet: wenige, erkannt: 1 } },
    ),
    [],
    "Basis zu klein",
  );
  assert.deepEqual(
    sperrklinke(
      { "src/a.ts": { gewertet: MINDEST_MUTANTEN, erkannt: MINDEST_MUTANTEN } },
      { "src/a.ts": { gewertet: wenige, erkannt: 1 } },
    ),
    [],
    "aktueller Stand zu klein",
  );
});

test("Dateien nur in einer der beiden Messungen (neu oder nicht gemessen) sind kein Befund", () => {
  assert.deepEqual(sperrklinke({ "src/alt.ts": { gewertet: 30, erkannt: 30 } }, {}), []);
  assert.deepEqual(sperrklinke({}, { "src/neu.ts": { gewertet: 30, erkannt: 1 } }), []);
});

test("parseBasis liest, was basisDatei schreibt (Rundreise), und lehnt kaputte Basen ab", () => {
  const basis: Basis = { "src/b.ts": { gewertet: 40, erkannt: 31 }, "src/a.ts": { gewertet: 30, erkannt: 30 } };
  assert.deepEqual(parseBasis(basisDatei(basis)), basis);
  assert.ok(basisDatei(basis).indexOf('"src/a.ts"') < basisDatei(basis).indexOf('"src/b.ts"'), "sortiert");

  assert.throws(() => parseBasis("kein json"), Abbruch);
  assert.throws(() => parseBasis(JSON.stringify({})), Abbruch);
  assert.throws(() => parseBasis(JSON.stringify({ dateien: { "src/a.ts": { gewertet: 3, erkannt: 4 } } })), Abbruch);
  assert.throws(() => parseBasis(JSON.stringify({ dateien: { "src/a.ts": { gewertet: -1, erkannt: 0 } } })), Abbruch);
});

test("prozent: eine Nachkommastelle mit Komma, ohne Rundung auf ganze Zahlen", () => {
  assert.equal(prozent({ gewertet: 1122, erkannt: 784 }), "69,9 %");
  assert.equal(prozent({ gewertet: 30, erkannt: 30 }), "100,0 %");
});

test("warnZeilen: je Befund eine Warnung im Format der GitHub-Actions-Anmerkung", () => {
  const [zeile] = warnZeilen([
    { datei: "src/a.ts", basis: { gewertet: 30, erkannt: 24 }, aktuell: { gewertet: 30, erkannt: 23 } },
  ]);
  assert.match(zeile, /^::warning title=Mutation Testing[^:]*::src\/a\.ts: Score 80,0 % \(Basis\) → 76,7 % /);
  assert.deepEqual(warnZeilen([]), []);
});
