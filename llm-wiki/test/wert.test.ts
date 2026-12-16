// Text eines Frontmatter-Werts (wertText): Sonar S6551 verbietet String() auf unbekannten Werten, der Ersatz ersetzt "[object Object]".
import { test } from "node:test";
import assert from "node:assert/strict";
import { wertText } from "../src/wiki/wert.ts";

test("wertText sollte Text, Zahlen und Wahrheitswerte als ihren Text geben", () => {
  assert.equal(wertText("human:ab"), "human:ab");
  assert.equal(wertText(2026), "2026");
  assert.equal(wertText(false), "false");
  assert.equal(wertText(7n), "7");
});

test("wertText sollte eine Datumsangabe so geben wie String() sie gibt", () => {
  const datum = new Date("2026-03-01T10:00:00Z");

  assert.equal(wertText(datum), String(datum));
});

test("wertText sollte fehlende Werte durch den Ersatz ersetzen, Standard leer", () => {
  assert.equal(wertText(undefined), "");
  assert.equal(wertText(null), "");
  assert.equal(wertText(undefined, "?"), "?");
  assert.equal(wertText(null, "ohne at"), "ohne at");
});

test("wertText sollte Listen und Objekte durch den Ersatz ersetzen statt sie als [object Object] zu zeigen", () => {
  assert.equal(wertText({ by: "human:ab" }), "");
  assert.equal(wertText(["a", "b"], "?"), "?");
});
