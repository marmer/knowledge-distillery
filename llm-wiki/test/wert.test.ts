// Text eines Frontmatter-Werts (wertText): Listen aus Text wie String(), Objekte und verschachtelte Werte durch den Ersatz.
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

test("wertText sollte eine Liste aus Text wie String() kommagetrennt geben, einelementig ohne Komma", () => {
  assert.equal(wertText(["a"]), String(["a"]));
  assert.equal(wertText(["a", "b"]), String(["a", "b"]));
  assert.equal(wertText(["a", null, 2]), String(["a", null, 2]));
  assert.equal(wertText([]), "");
});

test("wertText sollte Objekte und Listen mit Objekten oder Listen durch den Ersatz ersetzen statt sie als [object Object] zu zeigen", () => {
  assert.equal(wertText({ by: "human:ab" }), "");
  assert.equal(wertText([{ by: "human:ab" }], "?"), "?");
  assert.equal(wertText(["a", ["b"]], "?"), "?");
});
