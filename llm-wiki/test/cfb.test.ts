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

test("kleiner Strom über mehrere Minisektoren wird vollständig und in Reihenfolge gelesen", () => {
  const text = "Mini-Sektor ".repeat(40);
  const datei = verbund([{ name: "klein", strom: Buffer.from(text, "utf8") }]);
  assert.equal(liesStrom(datei, "klein")?.toString("utf8"), text);
});

test("liesStrom sollte bei einer abgeschnittenen Verbunddatei undefined liefern statt zu werfen", () => {
  const datei = verbund([{ name: "gross", strom: Buffer.alloc(12_000, 0x41) }]);

  assert.equal(liesStrom(datei.subarray(0, 600), "gross"), undefined);
});

test("liesStrom sollte bei einem Strom, dessen Sektoren hinter dem Dateiende liegen, keinen Inhalt liefern", () => {
  const datei = verbund([{ name: "gross", strom: Buffer.alloc(12_000, 0x41) }]);

  assert.equal(liesStrom(datei.subarray(0, 2000), "gross")?.length ?? 0, 0);
});

test("liesStrom sollte bei einer Verbunddatei mit anderer Wurzel als Wurzeleintrag undefined liefern", () => {
  const datei = verbund([{ name: "anders", strom: Buffer.from("x") }]);
  datei[1024 + 66] = 2;

  assert.equal(liesStrom(datei, "anders"), undefined);
});

test("liesStrom sollte einen Strom über 7 MB vollständig lesen, wenn seine FAT-Sektoren über die DIFAT-Kette liegen", () => {
  const strom = Buffer.alloc(7_500_000, 0x41);
  strom.write("ENDE", strom.length - 4, "utf8");
  const datei = verbund([{ name: "gross", strom }]);

  const gelesen = liesStrom(datei, "gross");

  assert.equal(gelesen?.length, strom.length);
  assert.equal(gelesen?.toString("utf8", gelesen.length - 4), "ENDE");
});
