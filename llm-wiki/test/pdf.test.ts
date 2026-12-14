import { test } from "node:test";
import assert from "node:assert/strict";
import { pdf } from "./pdf.ts";
import { lies, neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

function fassungVon(repo: string): string {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  return e.fassung;
}

test("auszug einer PDF-Fassung → eine Stelle je Seite mit deren Text, Zeilen getrennt", () => {
  const repo = neuesRepo({
    "raw/bericht.pdf": pdf([
      ["Architekturbericht", "Stand: 3. Maerz 2026"],
      [],
      ["Betrieb seit 2009 (Rechenzentrum)", "Zweite Zeile"],
    ]),
  });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.match(text, /adapter=pdf/);
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Seite 1]", "[Stelle: Seite 2]", "[Stelle: Seite 3]"]);
  const seite = (n: number) =>
    text.slice(text.indexOf(`[Stelle: Seite ${n}]`), text.indexOf(`[Stelle: Seite ${n + 1}]`) >>> 0);
  assert.match(seite(1), /^Architekturbericht$/m);
  assert.match(seite(1), /^Stand: 3\. Maerz 2026$/m);
  assert.equal(seite(2).replace("[Stelle: Seite 2]", "").trim(), "");
  assert.match(text.slice(text.indexOf("[Stelle: Seite 3]")), /^Betrieb seit 2009 \(Rechenzentrum\)$/m);
  assert.match(text.slice(text.indexOf("[Stelle: Seite 3]")), /^Zweite Zeile$/m);
});

test("auszug einer PDF ganz ohne Text (z. B. Scan) → Exit 4 wie bei leeren Vorlagen", () => {
  const repo = neuesRepo({ "raw/scan.pdf": pdf([[], []]) });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 4, r.stderr);
});

test("auszug einer beschädigten PDF → klarer Befund statt Absturz", () => {
  const repo = neuesRepo({ "raw/kaputt.pdf": "kein pdf" });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /PDF-Datei nicht lesbar/);
  assert.doesNotMatch(r.stderr, /at .*\.(ts|mjs):\d+/);
});
