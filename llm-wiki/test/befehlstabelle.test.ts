// Die Befehlstabelle lässt sich laden, ohne das CLI auszuführen (Grundlage für den Paritätstest der Completion).
import { test } from "node:test";
import assert from "node:assert/strict";
import { befehle, LESEND, OHNE_BRAIN } from "../src/befehlstabelle.ts";

test("Befehlstabelle lädt ohne Seiteneffekt und enthält Befehle", () => {
  assert.ok(Object.keys(befehle).length > 0);
  assert.equal(typeof befehle.skill, "function");
});

test("jeder Befehl in OHNE_BRAIN und LESEND steht auch in befehle", () => {
  for (const name of [...OHNE_BRAIN, ...LESEND]) assert.ok(name in befehle, `${name} fehlt in befehle`);
});
