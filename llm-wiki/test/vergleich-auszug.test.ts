// Diff-Algorithmik hinter der Auszug-Seam (src/auszug/vergleich.ts): 4-Pass-Stellen-Matching und
// LCS-Zeilen-Diff, getestet am Modul direkt (Spec #202, Ticket #209).
import { test } from "node:test";
import assert from "node:assert/strict";
import { paareStellen, zeilenUnterschied } from "../src/auszug/vergleich.ts";
import type { Stelle } from "../src/auszug/stellen.ts";

/** Stelle mit Kennung, Titel und Textzeilen (ohne die Überschrift, die steht im Titel). */
function stelle(kennung: string, titel: string | undefined, text: string): Stelle {
  return { kennung, titel, text };
}

test("paareStellen sollte Stellen mit gleicher Marke einander zuordnen", () => {
  const alt = [stelle("Abschnitt 1", "Ziele", "Drei Ziele.\n")];
  const neu = [stelle("Abschnitt 1", "Ziele", "Vier Ziele.\n")];

  const { paare, entfernt, hinzugefuegt } = paareStellen(alt, neu);

  assert.equal(paare.get(neu[0]), alt[0]);
  assert.deepEqual(entfernt, []);
  assert.deepEqual(hinzugefuegt, []);
});

test("paareStellen sollte bei umbenannter Marke gleiche Titel paaren", () => {
  const alt = [stelle("Abschnitt 1", "Ziele", "Drei Ziele.\n")];
  const neu = [stelle("Abschnitt 2", "Ziele", "Vier Ziele.\n")];

  const { paare } = paareStellen(alt, neu);

  assert.equal(paare.get(neu[0]), alt[0]);
});

test("paareStellen sollte bei umbenanntem und umnummeriertem Titel gleichen Text paaren", () => {
  const alt = [stelle("Abschnitt 1", "Ziele", "Drei Ziele.\n")];
  const neu = [stelle("Abschnitt 2", "Zielbild", "Drei Ziele.\n")];

  const { paare } = paareStellen(alt, neu);

  assert.equal(paare.get(neu[0]), alt[0]);
});

test("paareStellen sollte bei gleicher Kennung mit gemeinsamer Zeile paaren, auch wenn der Text sonst abweicht", () => {
  const alt = [stelle("Abschnitt 1", "Ziele", "Drei Ziele.\nAltes Ziel.\n")];
  const neu = [stelle("Abschnitt 1", "Zielbild", "Drei Ziele.\nNeues Ziel.\n")];

  const { paare } = paareStellen(alt, neu);

  assert.equal(paare.get(neu[0]), alt[0]);
});

test("paareStellen sollte nicht paarbare Stellen als entfernt und hinzugefügt melden", () => {
  const alt = [stelle("Abschnitt 1", "Ziele", "Drei Ziele.\n")];
  const neu = [stelle("Abschnitt 1", "Risiken", "Der Betrieb endet 2027.\n")];

  const { paare, entfernt, hinzugefuegt } = paareStellen(alt, neu);

  assert.equal(paare.size, 0);
  assert.deepEqual(entfernt, alt);
  assert.deepEqual(hinzugefuegt, neu);
});

test("zeilenUnterschied sollte die längste gemeinsame Teilfolge als gleich erkennen und nur die Änderung melden", () => {
  const alt = stelle("Abschnitt 1", "Teilnehmende", "Zeile A\nZeile B\nZeile C\n");
  const neu = stelle("Abschnitt 1", "Teilnehmende", "Zeile A\nZeile B neu\nZeile C\nZeile D\n");

  const d = zeilenUnterschied(alt, neu);

  assert.deepEqual(d.entfernt, ["Zeile B"]);
  assert.deepEqual(d.hinzugefuegt, ["Zeile B neu", "Zeile D"]);
});

test("zeilenUnterschied sollte bei leerer alter Stelle alle neuen Zeilen als hinzugefügt melden", () => {
  const alt = stelle("Abschnitt 1", "Neu", "");
  const neu = stelle("Abschnitt 1", "Neu", "Erste Zeile\nZweite Zeile\n");

  const d = zeilenUnterschied(alt, neu);

  assert.deepEqual(d.entfernt, []);
  assert.deepEqual(d.hinzugefuegt, ["Erste Zeile", "Zweite Zeile"]);
});

test("zeilenUnterschied sollte die eigene Überschrift der Stelle nicht als Inhaltszeile werten", () => {
  const alt = stelle("Abschnitt 1", "Ziele", "# Ziele\nDrei Ziele.\n");
  const neu = stelle("Abschnitt 1", "Ziele", "# Ziele\nDrei Ziele.\n");

  const d = zeilenUnterschied(alt, neu);

  assert.deepEqual(d.entfernt, []);
  assert.deepEqual(d.hinzugefuegt, []);
});
