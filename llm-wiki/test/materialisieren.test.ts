// Materialisieren einzelner Fassungen (Spec #195, Ticket #199): ./brain fassungen --materialisieren <id>
// zieht eine als Referenz erfasste, derzeit nicht erreichbare Fassung explizit als Kopie nach
// raw/fassungen/<id>/<hash12><ext> und setzt ablage auf „kopie“ — Belege bleiben gültig (die
// Fassungs-Datei ändert sich nicht), kein Auto-Copy. Vorher meldet pruefen/hinweise die Quelle
// als nicht auflösbar (herkunft-nicht-aufloesbar); danach funktionieren Auszug und Vergleich.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { brainCli, brainCliJson, gibtEs, lies, neuesRepo, schreibe } from "./hilfen.ts";

type Eintrag = { quelle: string; pfad: string; status: string; fassung: string; vorige?: string };
type Befund = { regel: string; datei: string; meldung: string };
type RegisterJson = {
  quellen: { id: string; pfad: string; fassungen: { pruefsumme: string; datei: string; ablage?: string }[] }[];
};

const ALT = "# Termine\n\nDer Workshop fand am 12.03.2026 statt.\n";
const NEU = "# Termine\n\nDer Workshop fand am 13.03.2026 statt.\n";

/** Externer Ordner außerhalb des Test-Repos. */
function externerOrdner(dateien: Record<string, string>): string {
  const ordner = mkdtempSync(join(tmpdir(), "materialisieren-extern-"));
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ordner, pfad)), { recursive: true });
    writeFileSync(join(ordner, pfad), inhalt);
  }
  return ordner;
}

/** Quellenseite mit einem Beleg auf die Fassung. */
function quellenseite(fassung: string): string {
  return `---
type: quelle
title: Workshop
description: Eine Beispielquelle
sources:
  - id: ws-termin
    resource: ${fassung}
    x-brain-stelle: Abschnitt 1 – Termine
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

Der Workshop fand am 13.03.2026 statt.[^ws-termin]

[^ws-termin]: Workshop, Abschnitt 1 – Termine
`;
}

/**
 * Test-Brain: Quelle „ablage“ (externer Ordner mit workshop.md) mit zwei Referenz-Fassungen —
 * alt und neu; keine Bytes in raw/ — samt belegter Quellenseite auf die neuere Fassung.
 */
function brainMitReferenz(): { repo: string; ordner: string; quelle: string; alt: string; neu: string } {
  const ordner = externerOrdner({ "workshop.md": ALT });
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${ordner}\n` });
  const [altE] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");
  writeFileSync(join(ordner, "workshop.md"), NEU);
  const [neuE] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");
  assert.equal(neuE.status, "geändert");
  schreibe(repo, { "content/quellen/workshop.md": quellenseite(neuE.fassung) });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as RegisterJson;
  const fassungen = register.quellen.find((q) => q.id === "ablage")!.fassungen;
  assert.equal(fassungen.length, 2);
  assert.equal(fassungen[0].ablage, "referenz");
  assert.equal(fassungen[1].ablage, "referenz");
  assert.equal(gibtEs(repo, neuE.fassung), false, "Referenz-Modus: keine Bytes in raw/");
  return { repo, ordner, quelle: "ablage", alt: altE.fassung, neu: neuE.fassung };
}

/** Befunde von pruefen (Exit-Code 1 bei Befunden) — als Liste, auch wenn es Befunde gibt. */
function pruefenBefunde(repo: string): Befund[] {
  const r = brainCli(repo, "pruefen");
  assert.ok([0, 1].includes(r.code), r.stderr);
  return JSON.parse(r.stdout) as Befund[];
}

function hinweiseOf(repo: string, regel: string): Befund[] {
  return brainCliJson<Befund[]>(repo, "hinweise").filter((h) => h.regel === regel);
}

function ablagen(repo: string): string[] {
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as RegisterJson;
  return register.quellen.find((q) => q.id === "ablage")!.fassungen.map((f) => `${f.datei}:${f.ablage}`);
}

test("Ende-zu-Ende: nicht erreichbare Referenz-Fassung wird gemeldet, materialisiert und ist danach auszug-/vergleichbar", () => {
  const { repo, ordner, quelle, alt, neu } = brainMitReferenz();

  // Original vorübergehend nicht erreichbar: pruefen meldet die Referenz-Fassung als nicht auflösbar,
  // hinweise ebenso, und der Auszug bricht mit dem Hinweis ab.
  rmSync(join(ordner, "workshop.md"));
  const befunde = pruefenBefunde(repo).filter((b) => b.regel === "quellen-pfade");
  assert.equal(befunde.length, 1, JSON.stringify(befunde));
  assert.equal(befunde[0].datei, "content/quellen/workshop.md");
  assert.match(befunde[0].meldung, /nicht auflösbar/);
  assert.match(befunde[0].meldung, /--materialisieren/);
  const hinweise = hinweiseOf(repo, "herkunft-nicht-aufloesbar");
  assert.equal(hinweise.length, 1, JSON.stringify(hinweise));
  assert.match(hinweise[0].meldung, /ablage/);
  assert.match(hinweise[0].meldung, /--materialisieren/);
  const auszugVorher = brainCli(repo, "auszug", neu);
  assert.notEqual(auszugVorher.code, 0);
  assert.match(auszugVorher.stderr, /herkunft-nicht-aufloesbar/);

  // Original wieder erreichbar, dann materialisieren: die Quelle (neueste Fassung) und die ältere
  // Fassung einzeln per Datei. Die ältere Fassung löst sich nur auf, solange das Original ihren
  // Stand (ALT) enthält — danach wieder den neuen Stand zurückschreiben.
  writeFileSync(join(ordner, "workshop.md"), NEU);
  const rNeu = brainCliJson<Eintrag[]>(repo, "fassungen", "--materialisieren", quelle);
  assert.equal(rNeu.length, 1);
  assert.equal(rNeu[0].status, "materialisiert");
  assert.equal(rNeu[0].quelle, quelle);
  assert.equal(rNeu[0].fassung, neu, "die Fassungs-Datei bleibt — Belege bleiben gültig");
  writeFileSync(join(ordner, "workshop.md"), ALT);
  const rAlt = brainCliJson<Eintrag[]>(repo, "fassungen", "--materialisieren", alt);
  assert.equal(rAlt[0].status, "materialisiert");
  assert.equal(rAlt[0].fassung, alt);
  writeFileSync(join(ordner, "workshop.md"), NEU);
  assert.equal(lies(repo, neu), NEU, "die Bytes liegen jetzt als Kopie in raw/");
  assert.equal(lies(repo, alt), ALT);
  assert.deepEqual(ablagen(repo), [`${alt}:kopie`, `${neu}:kopie`]);

  // Selbst ohne externes Original bleiben Belege gültig und Auszug/Vergleich funktionieren.
  rmSync(join(ordner, "workshop.md"));
  assert.deepEqual(pruefenBefunde(repo), [], "Belege bleiben gültig und prüfbar");
  const auszugNachher = brainCli(repo, "auszug", neu);
  assert.equal(auszugNachher.code, 0, auszugNachher.stderr);
  assert.ok(lies(repo, auszugNachher.stdout.trim()).includes("13.03.2026"));
  const vergleich = brainCliJson<{ stellen: { status: string; hinzugefuegt: string[] }[] }>(
    repo,
    "vergleich",
    alt,
    neu,
  );
  const geaendert = vergleich.stellen.find((s) => s.status === "geändert");
  assert.ok(geaendert, JSON.stringify(vergleich.stellen));
  assert.deepEqual(geaendert.hinzugefuegt, ["Der Workshop fand am 13.03.2026 statt."]);
});

test("--materialisieren <fassung> materialisiert genau die benannte Fassung, nicht die neueste", () => {
  const { repo, ordner, alt, neu } = brainMitReferenz();
  // Die ältere Fassung ist nur auflösbar, solange das Original ihren Stand (ALT) enthält.
  writeFileSync(join(ordner, "workshop.md"), ALT);

  const r = brainCliJson<Eintrag[]>(repo, "fassungen", "--materialisieren", alt);

  assert.equal(r[0].status, "materialisiert");
  assert.equal(r[0].fassung, alt);
  assert.equal(lies(repo, alt), ALT);
  assert.deepEqual(ablagen(repo), [`${alt}:kopie`, `${neu}:referenz`], "die neuere Referenz-Fassung bleibt referenz");
  assert.equal(gibtEs(repo, neu), false);
});

test("pruefen: erreichbare Referenz-Fassung in sources ist kein Befund (kein False Positive im Referenz-Modus)", () => {
  const { repo, alt } = brainMitReferenz();

  // Die belegte neueste Fassung ist über das externe Original auflösbar: kein Befund in pruefen.
  assert.deepEqual(
    pruefenBefunde(repo).filter((b) => b.regel === "quellen-pfade"),
    [],
  );
  // Der Hinweis zur nicht auflösbaren Herkunft nennt genau die ältere, abweichende Referenz-Fassung
  // (das Original enthält inzwischen den neueren Stand), nicht die erreichbare neueste.
  const hinweise = hinweiseOf(repo, "herkunft-nicht-aufloesbar");
  assert.ok(hinweise.length > 0, "die ältere Referenz-Fassung ist nicht auflösbar und wird gemeldet");
  assert.ok(
    hinweise.every((h) => h.meldung.includes(alt)),
    JSON.stringify(hinweise),
  );
});

test("--materialisieren mit unbekannter ID bricht ab, ohne etwas zu ändern", () => {
  const { repo } = brainMitReferenz();
  const vorher = lies(repo, "raw/quellenregister.json");

  const r = brainCli(repo, "fassungen", "--materialisieren", "unbekannt");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Keine Quelle oder Fassung/);
  assert.match(r.stderr, /unbekannt/);
  assert.equal(lies(repo, "raw/quellenregister.json"), vorher);
});

test("--materialisieren einer Quelle, deren neueste Fassung schon Kopie ist, bricht ab", () => {
  const { repo, ordner, quelle, neu } = brainMitReferenz();
  writeFileSync(join(ordner, "workshop.md"), NEU);
  const r = brainCli(repo, "fassungen", "--materialisieren", quelle);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(lies(repo, neu), NEU);

  const danach = brainCli(repo, "fassungen", "--materialisieren", quelle);

  assert.notEqual(danach.code, 0);
  assert.match(danach.stderr, /Kopie/);
});

test("--materialisieren bei nicht erreichbarem Original bricht mit herkunft-nicht-aufloesbar ab und ändert nichts", () => {
  const { repo, ordner, neu } = brainMitReferenz();
  rmSync(join(ordner, "workshop.md"));
  const vorher = lies(repo, "raw/quellenregister.json");

  const r = brainCli(repo, "fassungen", "--materialisieren", "ablage");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /herkunft-nicht-aufloesbar/);
  assert.equal(lies(repo, "raw/quellenregister.json"), vorher, "ablage bleibt referenz");
  assert.equal(gibtEs(repo, neu), false, "keine Bytes in raw/");
});

test("--materialisieren einer Fassung, deren Original sich inzwischen geändert hat, bricht mit Prüfsummen-Hinweis ab", () => {
  const { repo, ordner, alt } = brainMitReferenz();
  // Das Original enthält inzwischen NEU; die ältere Fassung erwartet ALT → nicht auflösbar.
  writeFileSync(join(ordner, "workshop.md"), NEU);

  const r = brainCli(repo, "fassungen", "--materialisieren", alt);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /herkunft-nicht-aufloesbar/);
  assert.match(r.stderr, /Prüfsumme/);
  assert.equal(gibtEs(repo, alt), false, "keine Bytes in raw/");
});

test("--materialisieren ohne Wert oder mit anderen Schaltern bricht ab", () => {
  const { repo, quelle } = brainMitReferenz();

  const ohneWert = brainCli(repo, "fassungen", "--materialisieren");
  assert.notEqual(ohneWert.code, 0);
  assert.match(ohneWert.stderr, /--materialisieren/);

  const mitExtern = brainCli(repo, "fassungen", "--materialisieren", quelle, "--extern");
  assert.notEqual(mitExtern.code, 0);
  assert.match(mitExtern.stderr, /--materialisieren/);

  const mitAblage = brainCli(repo, "fassungen", "--materialisieren", quelle, "--ablage", "kopie");
  assert.notEqual(mitAblage.code, 0);
  assert.match(mitAblage.stderr, /--materialisieren/);

  const mitAuswahl = brainCli(repo, "fassungen", "--materialisieren", quelle, "ablage/workshop.md");
  assert.notEqual(mitAuswahl.code, 0);
  assert.match(mitAuswahl.stderr, /--materialisieren/);
});
