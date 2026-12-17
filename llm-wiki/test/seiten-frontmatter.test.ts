// Frontmatter einer Wiki-Seite: ladeSeite liest das YAML-Objekt und meldet kein Objekt oder kein gültiges YAML.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ladeSeite } from "../src/wiki/seiten.ts";
import { neuesRepo } from "./hilfen.ts";

test("ladeSeite: Frontmatter als YAML-Objekt wird übernommen, ohne Fehler", () => {
  const wurzel = neuesRepo({ "content/a.md": "---\ntitel: Eins\n---\nText\n" });
  const seite = ladeSeite(wurzel, "content/a.md");
  assert.deepEqual(seite.frontmatter, { titel: "Eins" });
  assert.equal(seite.frontmatterFehler, undefined);
});

test("ladeSeite: Frontmatter als Liste (kein Objekt) wird als Fehler gemeldet", () => {
  const wurzel = neuesRepo({ "content/b.md": "---\n- eins\n- zwei\n---\nText\n" });
  const seite = ladeSeite(wurzel, "content/b.md");
  assert.equal(seite.frontmatter, null);
  assert.equal(seite.frontmatterFehler, "Frontmatter ist kein YAML-Objekt");
});

test("ladeSeite: Frontmatter mit ungültigem YAML wird mit der ersten Zeile der Ursache gemeldet", () => {
  const wurzel = neuesRepo({ "content/c.md": "---\nschluessel: [offen\n---\nText\n" });
  const seite = ladeSeite(wurzel, "content/c.md");
  assert.equal(seite.frontmatter, null);
  assert.match(seite.frontmatterFehler ?? "", /^Frontmatter ist kein gültiges YAML: \S/);
  assert.doesNotMatch(seite.frontmatterFehler ?? "", /\n/);
});
