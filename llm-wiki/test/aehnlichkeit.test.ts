// Ähnlichkeitsmeldung in `./brain auszug`: Der Auszug einer Fassung wird gegen die Auszüge der
// anderen Quellen gestellt (mögliche Zweitfassung/Resave, Schritt 4); das Entscheiden bleibt beim Agenten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

type Eintrag = { quelle: string; fassung: string };
type Treffer = { quelle: string; fassung: string; wert: number; umfang?: { eigene: number; andere: number } };

function fassung(repo: string, quelle: string): string {
  const eintrag = brainCliJson<Eintrag[]>(repo, "fassungen").find((e) => e.quelle === quelle);
  assert.ok(eintrag, `Fassung von ${quelle} fehlt`);
  return eintrag.fassung;
}

/** Langer, facher Text, damit genug Fünf-Wort-Folgen für den Vergleich entstehen. */
const LANG = Array.from(
  { length: 40 },
  (_, i) =>
    `Absatz ${i}: Der nächtliche Stapellauf verarbeitet die Lieferdateien der Zulieferer, prüft jeden Satz gegen die Stammdaten und meldet die Fehlfälle in der Warteschlange zurück.`,
).join("\n\n");
/** Wie LANG, aber in einem Absatz abweichend – byte-identische Dateien würde `fassungen` als doppelt melden. */
const ZWEITFASSUNG = Array.from({ length: 40 }, (_, i) =>
  i === 20
    ? "Absatz 20: Die Stammdaten prüft das System je Satz, die Fehlfälle wandern zurück in die Warteschlange des Teams."
    : `Absatz ${i}: Der nächtliche Stapellauf verarbeitet die Lieferdateien der Zulieferer, prüft jeden Satz gegen die Stammdaten und meldet die Fehlfälle in der Warteschlange zurück.`,
).join("\n\n");

const ANDERER = Array.from(
  { length: 40 },
  (_, i) =>
    `Absatz ${i}: Der Workshop besprach die Qualitätstore des Systems, sammelte Szenarien auf der Moderationswand und vereinbarte Folgetermine mit dem Projektteam.`,
).join("\n\n");

test("auszug einer Zweitfassung → Meldung der ähnlichen Quelle, Exit-Code bleibt 0", () => {
  const repo = neuesRepo({ "raw/alpha.md": LANG, "raw/beta.md": ZWEITFASSUNG });
  brainCliJson(repo, "fassungen");

  const r = brainCli(repo, "auszug", fassung(repo, "beta"));

  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /ähnelt/);
  assert.match(r.stderr, /Quelle alpha/);
  assert.match(r.stderr, /Zweitfassung|Resave/);
});

test("auszug --stellen → Feld aehnlich mit Quelle, Fassung und Wert", () => {
  const repo = neuesRepo({ "raw/alpha.md": LANG, "raw/beta.md": ZWEITFASSUNG });
  brainCliJson(repo, "fassungen");

  const liste = brainCliJson<{ aehnlich?: Treffer[] }>(repo, "auszug", fassung(repo, "beta"), "--stellen");

  assert.deepEqual(
    liste.aehnlich?.map((t) => t.quelle),
    ["alpha"],
  );
  assert.ok((liste.aehnlich?.[0].wert ?? 0) >= 0.7);
});

test("ähnliche Fassung → Meldung nennt den Umfang beider Auszüge in Wörtern", () => {
  const repo = neuesRepo({ "raw/alpha.md": LANG, "raw/beta.md": ZWEITFASSUNG });
  brainCliJson(repo, "fassungen");

  const r = brainCli(repo, "auszug", fassung(repo, "beta"));

  assert.equal(r.code, 0, r.stderr);
  const zahlen = [...r.stderr.matchAll(/(\d+) gegen (\d+) Wörter/g)];
  assert.equal(zahlen.length, 1, `Umfang fehlt in der Meldung: ${r.stderr}`);
  assert.ok(Number(zahlen[0][1]) > 100, "eigener Auszug soll hunderte Wörter haben");
  assert.ok(Number(zahlen[0][2]) > 100, "ähnlicher Auszug soll hunderte Wörter haben");
});

test("auszug --stellen → Feld aehnlich nennt auch den Umfang beider Auszüge", () => {
  const repo = neuesRepo({ "raw/alpha.md": LANG, "raw/beta.md": ZWEITFASSUNG });
  brainCliJson(repo, "fassungen");

  const liste = brainCliJson<{ aehnlich?: Treffer[] }>(repo, "auszug", fassung(repo, "beta"), "--stellen");

  assert.ok(liste.aehnlich?.[0].umfang);
  assert.ok(liste.aehnlich?.[0].umfang.eigene > 100);
  assert.ok(liste.aehnlich?.[0].umfang.andere > 100);
});

test("inhaltlich verschiedene Quellen → keine Ähnlichkeitsmeldung", () => {
  const repo = neuesRepo({ "raw/alpha.md": LANG, "raw/beta.md": ANDERER });
  brainCliJson(repo, "fassungen");

  const r = brainCli(repo, "auszug", fassung(repo, "beta"));

  assert.equal(r.code, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /ähnelt/);
});

test("einzige Quelle → keine Ähnlichkeitsmeldung", () => {
  const repo = neuesRepo({ "raw/alpha.md": LANG });
  brainCliJson(repo, "fassungen");

  const r = brainCli(repo, "auszug", fassung(repo, "alpha"));

  assert.equal(r.code, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /ähnelt/);
});
