// Ähnlichkeitsmeldung in `./brain auszug`: Der Auszug einer Fassung wird gegen die Auszüge der
// anderen Quellen gestellt (mögliche Zweitfassung/Resave, Schritt 4); das Entscheiden bleibt beim Agenten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli, brainCliJson, schreibe } from "./hilfen.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aehnliche, aehnlichMeldung } from "../src/auszug/aehnlich.ts";
import type { Quelle } from "../src/quellen/register.ts";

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

test("auszug --stellen sollte eine Quelle ohne lesbaren Auszug übergehen und die übrigen vergleichen", () => {
  const repo = neuesRepo({
    "raw/alpha.md": LANG,
    "raw/beta.md": ZWEITFASSUNG,
    "raw/kaputt.xlsx": "keine Tabelle",
  });
  brainCliJson(repo, "fassungen");

  const liste = brainCliJson<{ aehnlich?: Treffer[] }>(repo, "auszug", fassung(repo, "beta"), "--stellen");

  assert.deepEqual(
    liste.aehnlich?.map((t) => t.quelle),
    ["alpha"],
  );
});

const fassungEintrag = (datei: string) => ({ pruefsumme: "0".repeat(64), datei, erkannt: "2026-01-01T00:00:00Z" });

function registerMit(quellen: Quelle[], dateien: Record<string, string | Buffer>): string {
  const wurzel = mkdtempSync(join(tmpdir(), "brain-test-aehnlich-"));
  schreibe(wurzel, {
    ...dateien,
    "content/.gitkeep": "",
    "raw/quellenregister.json": JSON.stringify({ quellen }, null, 2),
  });
  return wurzel;
}

const quelle = (id: string, datei: string | null): Quelle => ({
  id,
  pfad: `raw/${id}.md`,
  fassungen: datei === null ? [] : [fassungEintrag(datei)],
});

test("aehnliche sollte eine sehr ähnliche Quelle nennen und die Quelle selbst auslassen", async () => {
  const beta = quelle("beta", "raw/beta.md");
  const wurzel = registerMit([quelle("alpha", "raw/alpha.md"), beta], {
    "raw/alpha.md": LANG,
    "raw/beta.md": ZWEITFASSUNG,
  });

  const treffer = await aehnliche(wurzel, beta, ZWEITFASSUNG);

  assert.deepEqual(
    treffer.map((t) => t.quelle),
    ["alpha"],
  );
  assert.ok(treffer[0].wert >= 0.7);
});

test("aehnliche sollte eine Quelle ohne Fassung und eine Quelle ohne lesbaren Auszug übergehen", async () => {
  const beta = quelle("beta", "raw/beta.md");
  const wurzel = registerMit(
    [quelle("alpha", "raw/alpha.md"), quelle("leer", null), quelle("kaputt", "raw/kaputt.xlsx"), beta],
    { "raw/alpha.md": LANG, "raw/beta.md": ZWEITFASSUNG, "raw/kaputt.xlsx": "keine Tabelle" },
  );

  const treffer = await aehnliche(wurzel, beta, ZWEITFASSUNG);

  assert.deepEqual(
    treffer.map((t) => t.quelle),
    ["alpha"],
  );
});

test("aehnliche sollte eine Quelle unterhalb der Grenze von 0,7 nicht nennen", async () => {
  const beta = quelle("beta", "raw/beta.md");
  const wurzel = registerMit([quelle("anderer", "raw/anderer.md"), beta], {
    "raw/anderer.md": ANDERER,
    "raw/beta.md": ZWEITFASSUNG,
  });

  const treffer = await aehnliche(wurzel, beta, ZWEITFASSUNG);

  assert.deepEqual(treffer, []);
});

test("aehnliche sollte bei einem zu kurzen Auszug keinen Vergleich durchführen", async () => {
  const beta = quelle("beta", "raw/beta.md");
  const wurzel = registerMit([quelle("alpha", "raw/alpha.md"), beta], {
    "raw/alpha.md": LANG,
    "raw/beta.md": "Kurzer Text.",
  });

  const treffer = await aehnliche(wurzel, beta, "Kurzer Text.");

  assert.deepEqual(treffer, []);
});

test("aehnlichMeldung sollte Fassung, Quelle, Prozentwert und Umfang beider Auszüge nennen", () => {
  const meldung = aehnlichMeldung({
    quelle: "alpha",
    fassung: "raw/alpha.md",
    wert: 0.83,
    umfang: { eigene: 120, andere: 150 },
  });

  assert.match(meldung, /Fassung raw\/alpha\.md der Quelle alpha/);
  assert.match(meldung, /83 % gemeinsamer Fünf-Wort-Folgen/);
  assert.match(meldung, /120 gegen 150 Wörter/);
});
