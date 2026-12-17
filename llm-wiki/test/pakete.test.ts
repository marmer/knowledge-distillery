// Format-Pakete (#139): Nur die beste Datei eines Pakets ist Quelle; Varianten sind weder Quelle noch offen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatRang } from "../src/quellen/pakete.ts";
import { brainCli, brainCliJson, lies, neuesRepo, schreibe } from "./hilfen.ts";

type Eintrag = { quelle: string; pfad: string; status: string; original?: string };
type Offen = { ort: string; pfad: string; original: string };
type Hinweis = { regel: string; datei: string; meldung: string };

/** Ordner außerhalb des Repos mit je einer Datei; liefert Dateiname → Pfad. */
function dateien(namen: string[]): Record<string, string> {
  const ordner = mkdtempSync(join(tmpdir(), "wiki-pakete-"));
  const pfade: Record<string, string> = {};
  for (const n of namen) {
    pfade[n] = join(ordner, n);
    writeFileSync(pfade[n], `Inhalt ${n}\n`);
  }
  return pfade;
}

const paketRepo = (zeilen: string[]) => neuesRepo({ ".local/externe-quellen.txt": `${zeilen.join("\n")}\n` });

test("Rangfolge: EPUB vor AZW3 vor MOBI vor PDF vor DOCX, unbekannte Endungen zuletzt", () => {
  const rang = (n: string) => formatRang(n);
  assert.ok(rang("a.epub") < rang("a.azw3"));
  assert.ok(rang("a.azw3") < rang("a.MOBI"));
  assert.ok(rang("a.mobi") < rang("a.PDF"));
  assert.ok(rang("a.pdf") < rang("a.docx"));
  assert.ok(rang("a.docx") < rang("a.xyz"));
  assert.equal(rang("a.xyz"), rang("ohne-endung"));
});

test("Paket aus PDF (Haupt) und EPUB (Variante): nur das EPUB wird offen gelistet und erfasst", () => {
  const p = dateien(["buch.pdf", "buch.epub"]);
  const repo = paketRepo([`buch ${p["buch.pdf"]}`, `buch-epub variante-von:buch ${p["buch.epub"]}`]);

  const offen = brainCliJson<Offen[]>(repo, "fassungen", "--extern", "--offen");
  assert.deepEqual(
    offen.map((o) => [o.ort, o.original]),
    [["buch-epub", p["buch.epub"]]],
  );

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");
  assert.deepEqual(
    ergebnis.map((e) => [e.status, e.pfad]),
    [["neu", "extern:buch-epub"]],
  );
  const register = lies(repo, "raw/quellenregister.json");
  assert.doesNotMatch(register, /wiki-pakete|buch\.pdf|buch\.epub/);
  assert.deepEqual(brainCliJson<Offen[]>(repo, "fassungen", "--extern", "--offen"), []);
});

test("Paket: Hauptdatei EPUB gewinnt gegen PDF und DOCX; Varianten erscheinen nie", () => {
  const p = dateien(["b.epub", "b.pdf", "b.docx"]);
  const repo = paketRepo([
    `b ${p["b.epub"]}`,
    `b-pdf variante-von:b ${p["b.pdf"]}`,
    `b-docx variante-von:b ${p["b.docx"]}`,
  ]);
  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");
  assert.deepEqual(
    ergebnis.map((e) => e.pfad),
    ["extern:b"],
  );
});

test("Paket: AZW3 gewinnt gegen MOBI und PDF, EPUB gewinnt gegen AZW3", () => {
  const p = dateien(["k.pdf", "k.mobi", "k.azw3", "k.epub"]);
  const ohneEpub = paketRepo([
    `k ${p["k.pdf"]}`,
    `k-mobi variante-von:k ${p["k.mobi"]}`,
    `k-azw3 variante-von:k ${p["k.azw3"]}`,
  ]);
  const mitEpub = paketRepo([
    `k ${p["k.azw3"]}`,
    `k-epub variante-von:k ${p["k.epub"]}`,
    `k-mobi variante-von:k ${p["k.mobi"]}`,
  ]);

  const ohne = brainCliJson<Eintrag[]>(ohneEpub, "fassungen", "--extern");
  const mit = brainCliJson<Eintrag[]>(mitEpub, "fassungen", "--extern");

  assert.deepEqual(
    ohne.map((e) => e.pfad),
    ["extern:k-azw3"],
  );
  assert.deepEqual(
    mit.map((e) => e.pfad),
    ["extern:k-epub"],
  );
});

test("Paket: PDF gewinnt gegen DOCX, unbekannte Endung verliert; gleicher Rang: Haupteintrag", () => {
  const p = dateien(["a.docx", "a.pdf", "a.xyz", "c.pdf", "c2.pdf"]);
  const repo = paketRepo([
    `a ${p["a.docx"]}`,
    `a-xyz variante-von:a ${p["a.xyz"]}`,
    `a-pdf variante-von:a ${p["a.pdf"]}`,
    `c ${p["c.pdf"]}`,
    `c2 variante-von:c ${p["c2.pdf"]}`,
  ]);
  const offen = brainCliJson<Offen[]>(repo, "fassungen", "--extern", "--offen");
  assert.deepEqual(
    offen.map((o) => o.ort),
    ["a-pdf", "c"],
  );
});

test("Eintrag ohne Paket bleibt eigene Quelle", () => {
  const p = dateien(["x.epub"]);
  const repo = paketRepo([`x ${p["x.epub"]}`]);
  assert.deepEqual(
    brainCliJson<Offen[]>(repo, "fassungen", "--extern", "--offen").map((o) => o.ort),
    ["x"],
  );
});

test("hinweise: Hauptdatei und beste Datei nicht ingestiert → Hinweise (Exit 0); danach keine", () => {
  const p = dateien(["b.pdf", "b.epub"]);
  const repo = paketRepo([`b ${p["b.pdf"]}`, `b-epub variante-von:b ${p["b.epub"]}`]);

  const vorher = brainCliJson<Hinweis[]>(repo, "hinweise").filter((h) => /variante|paket/.test(h.regel));
  assert.deepEqual(vorher.map((h) => [h.regel, h.datei]).sort(), [
    ["paket-beste-nicht-ingestiert", "extern:b-epub"],
    ["variante-ohne-hauptdatei", "extern:b-epub"],
  ]);
  assert.doesNotMatch(JSON.stringify(vorher), /wiki-pakete/);
  assert.equal(brainCli(repo, "hinweise").code, 0);

  brainCliJson(repo, "fassungen", "--extern");
  // Hauptdatei (PDF) ist nicht ingestiert, aber die beste Datei (EPUB) schon: nur der Variantenhinweis bleibt.
  const danach = brainCliJson<Hinweis[]>(repo, "hinweise").filter((h) => /variante|paket/.test(h.regel));
  assert.deepEqual(
    danach.map((h) => h.regel),
    ["variante-ohne-hauptdatei"],
  );
});

test("hinweise: Paket mit ingestierter bester Hauptdatei ohne Hinweis", () => {
  const p = dateien(["b.epub", "b.pdf"]);
  const repo = paketRepo([`b ${p["b.epub"]}`, `b-pdf variante-von:b ${p["b.pdf"]}`]);
  brainCliJson(repo, "fassungen", "--extern");
  assert.deepEqual(
    brainCliJson<Hinweis[]>(repo, "hinweise").filter((h) => /variante|paket/.test(h.regel)),
    [],
  );
});

test("Fehler: Variante verweist auf unbekannten, späteren oder selbst varianten Haupteintrag; Ordner im Paket", () => {
  const p = dateien(["a.pdf", "a.epub"]);
  const ordner = mkdtempSync(join(tmpdir(), "wiki-pakete-"));
  const faelle: string[][] = [
    [`v variante-von:fehlt ${p["a.epub"]}`],
    [`v variante-von:h ${p["a.epub"]}`, `h ${p["a.pdf"]}`],
    [`h ${p["a.pdf"]}`, `v variante-von:h ${p["a.epub"]}`, `w variante-von:v ${p["a.epub"]}`],
    [`h ${ordner}`, `v variante-von:h ${p["a.epub"]}`],
    [`h ${p["a.pdf"]}`, `v variante-von:h ${ordner}`],
    [`h ${p["a.pdf"]}`, `v variante-von:h`],
  ];
  for (const zeilen of faelle) {
    const repo = paketRepo(zeilen);
    const r = brainCli(repo, "fassungen", "--extern", "--offen");
    assert.notEqual(r.code, 0, zeilen.join(" | "));
    assert.match(r.stderr, /externe-quellen/);
  }
  schreibe(neuesRepo(), {});
});

test("schon erfasste Datei wird später Variante: --bekannte erkennt Änderungen weiter, --offen listet sie nicht", () => {
  const p = dateien(["b.pdf", "b.epub"]);
  const repo = paketRepo([`b ${p["b.pdf"]}`]);
  brainCliJson(repo, "fassungen", "--extern");
  writeFileSync(join(repo, ".local/externe-quellen.txt"), `b ${p["b.pdf"]}\nb-epub variante-von:b ${p["b.epub"]}\n`);
  writeFileSync(p["b.pdf"], "Geänderter Inhalt\n");

  const bekannte = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "--bekannte");
  assert.deepEqual(
    bekannte.map((e) => [e.status, e.pfad]),
    [["geändert", "extern:b"]],
  );
  assert.deepEqual(
    brainCliJson<Offen[]>(repo, "fassungen", "--extern", "--offen").map((o) => o.ort),
    ["b-epub"],
  );
});

test("schon erfasste Hauptdatei wird abgelöst: --bekannte erkennt Änderungen, --offen listet sie nicht", () => {
  const p = dateien(["b.pdf", "b.epub"]);
  const repo = paketRepo([`b ${p["b.pdf"]}`]);
  brainCliJson(repo, "fassungen", "--extern");
  writeFileSync(join(repo, ".local/externe-quellen.txt"), `b ${p["b.pdf"]}\nb-epub variante-von:b ${p["b.epub"]}\n`);
  brainCliJson(repo, "fassungen", "--extern");
  writeFileSync(p["b.pdf"], "Noch ein Stand\n");

  assert.deepEqual(
    brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "--bekannte").map((e) => [e.status, e.pfad]),
    [
      ["geändert", "extern:b"],
      ["unverändert", "extern:b-epub"],
    ],
  );
  assert.deepEqual(
    brainCliJson<Offen[]>(repo, "fassungen", "--extern", "--offen").map((o) => o.ort),
    [],
  );
});
