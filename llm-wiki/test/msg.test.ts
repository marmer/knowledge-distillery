// Msg-Adapter (Outlook-Nachrichten): Betreff, Absender und Text sind eine Stelle; beschädigte
// Dateien geben einen klaren Befund statt Absturz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { msg } from "./msg.ts";
import { verbund } from "./cfb.ts";
import { lies, neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";
import { Abbruch } from "../src/abbruch.ts";
import { adapterFuer } from "../src/auszug/adapter.ts";

const msgAdapter = adapterFuer(".msg")!;
const fassung = { datei: "raw/mail.msg", transkriptionsDatei: "", transkription: null, excelZeilen: 50 };

function fassungVon(repo: string): string {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  return e.fassung;
}

test("auszug einer Outlook-Nachricht (msg) → Betreff, Absender und Text als eine Stelle", () => {
  const repo = neuesRepo({
    "raw/mail.msg": msg({ betreff: "Termin", absender: "Anna", text: "Wir treffen uns am 3. März." }),
  });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Nachricht 1]"]);
  assert.match(text, /Betreff: Termin/);
  assert.match(text, /Von: Anna/);
  assert.match(text, /Wir treffen uns am 3\. März\./);
  assert.match(text, /adapter=msg/);
});

test("auszug einer msg, deren Text auch als Binärstrom liegt → der Unicode-Text bleibt lesbar", () => {
  // Manche Exporteure legen den Nachrichtentext doppelt ab: als Unicode-Strom (__substg1.0_1000001F)
  // und zusätzlich als Binärstrom (__substg1.0_10000102). msgreader mappt beide auf „body“, der
  // Binärstrom gewinnt – der Adapter darf daran nicht scheitern (Fassung d369c51c6980).
  const repo = neuesRepo({
    "raw/mail.msg": verbund([
      { name: "__substg1.0_0037001F", strom: Buffer.from("Termin", "utf16le") },
      { name: "__substg1.0_0C1A001F", strom: Buffer.from("Anna", "utf16le") },
      { name: "__substg1.0_1000001F", strom: Buffer.from("Wir treffen uns am 3. März.", "utf16le") },
      { name: "__substg1.0_10000102", strom: Buffer.from([0xcd, 0xbc, 0x5e, 0x33, 0x11, 0x00, 0x16, 0x00]) },
    ]),
  });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Nachricht 1]"]);
  assert.match(text, /Betreff: Termin/);
  assert.match(text, /Von: Anna/);
  assert.match(text, /Wir treffen uns am 3\. März\./);
});

test("auszug einer beschädigten msg → klarer Befund statt Absturz", () => {
  const repo = neuesRepo({ "raw/kaputt.msg": "keine Nachricht" });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /nicht lesbar/);
  assert.doesNotMatch(r.stderr, /at .*\.ts:\d+/);
});

test("msg-Adapter sollte eine Nachricht, deren Text nur als Binärstrom in UTF-16 vorliegt, lesbar übernehmen", async () => {
  const inhalt = verbund([
    { name: "__substg1.0_0037001F", strom: Buffer.from("Termin", "utf16le") },
    { name: "__substg1.0_10000102", strom: Buffer.from("Wir treffen uns am 3. März.", "utf16le") },
  ]);

  const text = await msgAdapter.auszug(inhalt, fassung);

  assert.match(text, /^Betreff: Termin$/m);
  assert.match(text, /^Wir treffen uns am 3\. März\.$/m);
});

test("msg-Adapter sollte eine Nachricht ohne Textstrom mit leerem Text liefern und nichts dazu erfinden", async () => {
  const inhalt = verbund([{ name: "__substg1.0_0037001F", strom: Buffer.from("Termin", "utf16le") }]);

  const text = await msgAdapter.auszug(inhalt, fassung);

  assert.equal(text, "[Stelle: Nachricht 1]\n\nBetreff: Termin\nVon: \n\n\n");
});

test("msg-Adapter sollte eine abgeschnittene Nachricht mit Exit 3 und klarer Meldung abbrechen", () => {
  const inhalt = msg({ betreff: "Termin", absender: "Anna", text: "Wir treffen uns am 3. März." }).subarray(0, 600);

  assert.throws(
    () => msgAdapter.auszug(inhalt, fassung),
    (f: unknown) => f instanceof Abbruch && f.code === 3 && /nicht lesbar/.test(f.message),
  );
});
