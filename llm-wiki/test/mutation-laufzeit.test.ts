// Laufzeit je Datei im Wochenlauf (ADR 0011, Ticket #168): Einlesen der laufzeit.tsv und der Abschnitt dazu.
import { test } from "node:test";
import assert from "node:assert/strict";
import { laufzeitAbschnitt, parseLaufzeiten } from "../src/mutation/laufzeit.ts";

test("parseLaufzeiten sollte jede Zeile als Datei, Sekunden, Ergebnis und Exit-Code lesen", () => {
  const text = "src/wiki/zeit.ts\t1128\tok\t0\nsrc/wiki/verfall.ts\t1800\tzeitlimit\t124\n";

  const laufzeiten = parseLaufzeiten(text);

  assert.deepEqual(laufzeiten, [
    { datei: "src/wiki/zeit.ts", sekunden: 1128, ergebnis: "ok", exit: 0 },
    { datei: "src/wiki/verfall.ts", sekunden: 1800, ergebnis: "zeitlimit", exit: 124 },
  ]);
});

test("parseLaufzeiten sollte Zeilen mit unbekanntem Ergebnis oder ohne Datei überspringen", () => {
  const text = "src/wiki/zeit.ts\t10\tunbekannt\t0\n\t5\tok\t0\n";

  const laufzeiten = parseLaufzeiten(text);

  assert.deepEqual(laufzeiten, []);
});

test("laufzeitAbschnitt sollte die längste Datei zuerst mit Minuten auf eine Nachkommastelle zeigen", () => {
  const laufzeiten = parseLaufzeiten("src/a.ts\t60\tok\t0\nsrc/b.ts\t1128\tok\t0\n");

  const md = laufzeitAbschnitt(laufzeiten).join("\n");

  assert.match(md, /\| src\/b\.ts \| 18,8 \| ok \|\n\| src\/a\.ts \| 1,0 \| ok \|/);
  assert.match(md, /Keine Funde ohne Messung\./);
});

test("laufzeitAbschnitt sollte eine Datei mit Zeitlimit als Fund ausweisen, nicht als Messung", () => {
  const laufzeiten = parseLaufzeiten("src/hang.ts\t1800\tzeitlimit\t124\n");

  const md = laufzeitAbschnitt(laufzeiten).join("\n");

  assert.match(md, /### Funde ohne Messung/);
  assert.match(md, /- src\/hang\.ts: Zeitlimit überschritten \(Exit 124\); der Shard lief weiter/);
});
