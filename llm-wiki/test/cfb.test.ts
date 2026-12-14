// CFB-Leser (src/auszug/adapter/cfb.ts): liest einzelne Ströme aus OLE-Verbunddateien; gebaut
// werden die Verbunddateien mit der Testhilfe ./cfb.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { verbund } from "./cfb.ts";
import { liesStrom } from "../src/auszug/adapter/cfb.ts";

test("kleiner Strom (< 4096 Bytes) liegt im Mini-Strom", () => {
  const datei = verbund([{ name: "__substg1.0_0037001F", strom: Buffer.from("Kurz", "utf16le") }]);
  assert.equal(liesStrom(datei, "__substg1.0_0037001F")?.toString("utf16le"), "Kurz");
});

test("großer Strom (≥ 4096 Bytes) liegt über mehrere Sektoren", () => {
  const text = "Stück ".repeat(2000); // 12 000 Bytes, mehr als ein 512-Byte-Sektor
  const datei = verbund([{ name: "gross", strom: Buffer.from(text, "utf8") }]);
  assert.equal(liesStrom(datei, "gross")?.toString("utf8"), text);
});

test("Ströme in Speichern unter der Wurzel sind erreichbar", () => {
  const datei = verbund([{ name: "Speicher", kinder: [{ name: "innen", strom: Buffer.from("gefunden") }] }]);
  assert.equal(liesStrom(datei, "innen")?.toString(), "gefunden");
});

test("fehlender oder unlesbarer Strom → undefined statt Fehler", () => {
  const datei = verbund([{ name: "anders", strom: Buffer.from("x") }]);
  assert.equal(liesStrom(datei, "__substg1.0_1000001F"), undefined);
  assert.equal(liesStrom(Buffer.from("keine Verbunddatei"), "irgendwas"), undefined);
  assert.equal(liesStrom(Buffer.alloc(0), "irgendwas"), undefined);
});
