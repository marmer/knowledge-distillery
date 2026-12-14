// Doc-Adapter (altes Word, Word 97–2003): Der ganze Text ist eine Stelle; beschädigte Dateien
// geben einen klaren Befund statt Absturz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { doc } from "./doc.ts";
import { lies, neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

function fassungVon(repo: string): string {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  return e.fassung;
}

test("auszug eines alten Word-Formats (doc) → der ganze Text als eine Stelle „Abschnitt 1“", () => {
  const repo = neuesRepo({
    "raw/protokoll.doc": doc(["Protokoll", "Teilnehmende: A, B", "Drei Systeme werden abgelöst."]),
  });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Abschnitt 1]"]);
  assert.match(text, /Teilnehmende: A, B/);
  assert.match(text, /Drei Systeme werden abgelöst/);
  assert.match(text, /adapter=doc/);
});

test("auszug einer beschädigten doc → klarer Befund statt Absturz", () => {
  const repo = neuesRepo({ "raw/kaputt.doc": "kein Verbund" });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /nicht lesbar/);
  assert.doesNotMatch(r.stderr, /at .*\.ts:\d+/);
});
