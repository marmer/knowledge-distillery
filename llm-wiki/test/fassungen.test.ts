import { test } from "node:test";
import assert from "node:assert/strict";
import { brainCli, gibtEs, lies, neuesRepo, schreibe, brainCliJson } from "./hilfen.ts";

type Eintrag = { quelle: string; pfad: string; status: string; fassung: string; vorige?: string };

test("neue Datei in raw/ → Status neu, Fassung abgelegt, im Quellenregister", () => {
  const repo = neuesRepo({ "raw/Workshop Notizen.md": "# Workshop\n\nInhalt.\n" });

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen");

  assert.equal(ergebnis.length, 1);
  const [e] = ergebnis;
  assert.equal(e.status, "neu");
  assert.equal(e.pfad, "raw/Workshop Notizen.md");
  assert.equal(e.quelle, "workshop-notizen");
  assert.match(e.fassung, /^raw\/fassungen\/workshop-notizen\/[0-9a-f]{12}\.md$/);
  assert.equal(lies(repo, e.fassung), "# Workshop\n\nInhalt.\n");
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen[0].id, "workshop-notizen");
  assert.equal(register.quellen[0].fassungen.length, 1);
});

test("unveränderte Quelle → Status unverändert, keine weitere Fassung", () => {
  const repo = neuesRepo({ "raw/notiz.txt": "Text\n" });
  const [erste] = brainCliJson<Eintrag[]>(repo, "fassungen");

  const [zweite] = brainCliJson<Eintrag[]>(repo, "fassungen");

  assert.equal(zweite.status, "unverändert");
  assert.equal(zweite.fassung, erste.fassung);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen[0].fassungen.length, 1);
});

test("geänderte Quelle → Status geändert, neue Fassung, die vorige bleibt erhalten", () => {
  const repo = neuesRepo({ "raw/notiz.md": "alt\n" });
  const [erste] = brainCliJson<Eintrag[]>(repo, "fassungen");
  schreibe(repo, { "raw/notiz.md": "neu\n" });

  const [zweite] = brainCliJson<Eintrag[]>(repo, "fassungen");

  assert.equal(zweite.status, "geändert");
  assert.equal(zweite.vorige, erste.fassung);
  assert.notEqual(zweite.fassung, erste.fassung);
  assert.equal(lies(repo, erste.fassung), "alt\n");
  assert.equal(lies(repo, zweite.fassung), "neu\n");
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen[0].fassungen.length, 2);
});

test("Fassungen und Register selbst gelten nicht als Quellen", () => {
  const repo = neuesRepo({ "raw/a.md": "a\n", "raw/unterordner/b.md": "b\n" });
  brainCliJson(repo, "fassungen");

  const zweite = brainCliJson<Eintrag[]>(repo, "fassungen");

  assert.deepEqual(
    zweite.map((e) => [e.pfad, e.status]),
    [
      ["raw/a.md", "unverändert"],
      ["raw/unterordner/b.md", "unverändert"],
    ],
  );
  assert.ok(gibtEs(repo, "raw/fassungen/b"));
});

test("Kopie einer schon erfassten Quelle unter neuem Namen → Status doppelt, keine neue Quelle", () => {
  const repo = neuesRepo({ "raw/protokoll.md": "# Protokoll\n" });
  const [erste] = brainCliJson<Eintrag[]>(repo, "fassungen");
  schreibe(repo, { "raw/protokoll-kopie.md": "# Protokoll\n" });

  const ergebnis = brainCliJson<(Eintrag & { wie?: string })[]>(repo, "fassungen");

  const kopie = ergebnis.find((e) => e.pfad === "raw/protokoll-kopie.md")!;
  assert.equal(kopie.status, "doppelt");
  assert.equal(kopie.wie, "protokoll");
  assert.equal(kopie.fassung, erste.fassung);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.deepEqual(
    register.quellen.map((q: { id: string }) => q.id),
    ["protokoll"],
  );
  assert.equal(gibtEs(repo, "raw/fassungen/protokoll-kopie"), false);
});

test("fassungen sollte bei einer unbekannten Option abbrechen, ohne etwas anzulegen", () => {
  const repo = neuesRepo({ "raw/notiz.md": "Text\n" });

  const r = brainCli(repo, "fassungen", "--unbekannt");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Unbekannte Argumente: --unbekannt/);
  assert.equal(gibtEs(repo, "raw/quellenregister.json"), false);
  assert.equal(gibtEs(repo, "raw/fassungen"), false);
});
