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

test("pruefen sollte eine nicht erreichbare Referenz-Fassung als nicht auflösbar melden", () => {
  const { repo, ordner } = brainMitReferenz();
  // Original vorübergehend nicht erreichbar:
  rmSync(join(ordner, "workshop.md"));

  const befunde = pruefenBefunde(repo).filter((b) => b.regel === "quellen-pfade");

  assert.equal(befunde.length, 1, JSON.stringify(befunde));
  assert.equal(befunde[0].datei, "content/quellen/workshop.md");
  assert.match(befunde[0].meldung, /nicht auflösbar/);
  assert.match(befunde[0].meldung, /--materialisieren/);
});

test("hinweise sollte eine nicht erreichbare Referenz-Fassung mit herkunft-nicht-aufloesbar melden", () => {
  const { repo, ordner } = brainMitReferenz();
  rmSync(join(ordner, "workshop.md"));

  const hinweise = hinweiseOf(repo, "herkunft-nicht-aufloesbar");

  assert.equal(hinweise.length, 1, JSON.stringify(hinweise));
  assert.match(hinweise[0].meldung, /ablage/);
  assert.match(hinweise[0].meldung, /--materialisieren/);
});

test("auszug sollte bei nicht erreichbarem Original mit herkunft-nicht-aufloesbar abbrechen", () => {
  const { repo, ordner, neu } = brainMitReferenz();
  rmSync(join(ordner, "workshop.md"));

  const r = brainCli(repo, "auszug", neu);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /herkunft-nicht-aufloesbar/);
});

test("fassungen --materialisieren sollte die neueste Referenz-Fassung als Kopie nach raw/ ziehen und ablage auf kopie setzen", () => {
  const { repo, ordner, quelle, alt, neu } = brainMitReferenz();
  writeFileSync(join(ordner, "workshop.md"), NEU);

  const r = brainCliJson<Eintrag[]>(repo, "fassungen", "--materialisieren", quelle);

  assert.equal(r.length, 1);
  assert.equal(r[0].status, "materialisiert");
  assert.equal(r[0].quelle, quelle);
  assert.equal(r[0].fassung, neu, "die Fassungs-Datei bleibt — Belege bleiben gültig");
  assert.equal(lies(repo, neu), NEU, "die Bytes liegen jetzt als Kopie in raw/");
  assert.deepEqual(ablagen(repo), [`${alt}:referenz`, `${neu}:kopie`]);
});

test("auszug sollte nach dem Materialisieren auch ohne externes Original die Kopie in raw/ liefern", () => {
  const { repo, ordner, quelle, neu } = brainMitReferenz();
  writeFileSync(join(ordner, "workshop.md"), NEU);
  brainCliJson<Eintrag[]>(repo, "fassungen", "--materialisieren", quelle);
  rmSync(join(ordner, "workshop.md"));

  const r = brainCli(repo, "auszug", neu);

  assert.equal(r.code, 0, r.stderr);
  assert.ok(lies(repo, r.stdout.trim()).includes("13.03.2026"));
});

test("pruefen sollte nach dem Materialisieren auch ohne externes Original keine Befunde melden", () => {
  const { repo, ordner, quelle } = brainMitReferenz();
  writeFileSync(join(ordner, "workshop.md"), NEU);
  brainCliJson<Eintrag[]>(repo, "fassungen", "--materialisieren", quelle);
  rmSync(join(ordner, "workshop.md"));

  assert.deepEqual(pruefenBefunde(repo), [], "Belege bleiben gültig und prüfbar");
});

test("vergleich sollte nach dem Materialisieren beider Fassungen auch ohne externes Original beide Stände vergleichen", () => {
  const { repo, ordner, quelle, alt, neu } = brainMitReferenz();
  // Beide Referenz-Fassungen materialisieren: die ältere löst sich nur auf, solange das Original ihren Stand (ALT) enthält.
  writeFileSync(join(ordner, "workshop.md"), NEU);
  brainCliJson<Eintrag[]>(repo, "fassungen", "--materialisieren", quelle);
  writeFileSync(join(ordner, "workshop.md"), ALT);
  const rAlt = brainCliJson<Eintrag[]>(repo, "fassungen", "--materialisieren", alt);
  writeFileSync(join(ordner, "workshop.md"), NEU);
  rmSync(join(ordner, "workshop.md"));

  const vergleich = brainCliJson<{ stellen: { status: string; hinzugefuegt: string[] }[] }>(
    repo,
    "vergleich",
    alt,
    neu,
  );

  assert.equal(rAlt[0].status, "materialisiert");
  assert.equal(rAlt[0].fassung, alt);
  assert.equal(lies(repo, alt), ALT);
  assert.deepEqual(ablagen(repo), [`${alt}:kopie`, `${neu}:kopie`]);
  const geaendert = vergleich.stellen.find((s) => s.status === "geändert");
  assert.ok(geaendert, JSON.stringify(vergleich.stellen));
  assert.deepEqual(geaendert.hinzugefuegt, ["Der Workshop fand am 13.03.2026 statt."]);
});

test("fassungen --materialisieren sollte genau die benannte Fassung materialisieren, nicht die neueste", () => {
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

test("pruefen sollte eine erreichbare Referenz-Fassung in sources nicht als Befund melden (kein False Positive im Referenz-Modus)", () => {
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

test("fassungen --materialisieren sollte mit unbekannter ID abbrechen, ohne etwas zu ändern", () => {
  const { repo } = brainMitReferenz();
  const vorher = lies(repo, "raw/quellenregister.json");

  const r = brainCli(repo, "fassungen", "--materialisieren", "unbekannt");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Keine Quelle oder Fassung/);
  assert.match(r.stderr, /unbekannt/);
  assert.equal(lies(repo, "raw/quellenregister.json"), vorher);
});

test("fassungen --materialisieren sollte bei einer Quelle, deren neueste Fassung schon Kopie ist, abbrechen", () => {
  const { repo, ordner, quelle, neu } = brainMitReferenz();
  writeFileSync(join(ordner, "workshop.md"), NEU);
  const r = brainCli(repo, "fassungen", "--materialisieren", quelle);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(lies(repo, neu), NEU);

  const danach = brainCli(repo, "fassungen", "--materialisieren", quelle);

  assert.notEqual(danach.code, 0);
  assert.match(danach.stderr, /Kopie/);
});

test("fassungen --materialisieren sollte bei nicht erreichbarem Original mit herkunft-nicht-aufloesbar abbrechen und nichts ändern", () => {
  const { repo, ordner, neu } = brainMitReferenz();
  rmSync(join(ordner, "workshop.md"));
  const vorher = lies(repo, "raw/quellenregister.json");

  const r = brainCli(repo, "fassungen", "--materialisieren", "ablage");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /herkunft-nicht-aufloesbar/);
  assert.equal(lies(repo, "raw/quellenregister.json"), vorher, "ablage bleibt referenz");
  assert.equal(gibtEs(repo, neu), false, "keine Bytes in raw/");
});

test("fassungen --materialisieren sollte bei inzwischen geändertem Original mit Prüfsummen-Hinweis abbrechen", () => {
  const { repo, ordner, alt } = brainMitReferenz();
  // Das Original enthält inzwischen NEU; die ältere Fassung erwartet ALT → nicht auflösbar.
  writeFileSync(join(ordner, "workshop.md"), NEU);

  const r = brainCli(repo, "fassungen", "--materialisieren", alt);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /herkunft-nicht-aufloesbar/);
  assert.match(r.stderr, /Prüfsumme/);
  assert.equal(gibtEs(repo, alt), false, "keine Bytes in raw/");
});

test("fassungen --materialisieren sollte ohne Wert oder mit anderen Schaltern abbrechen", () => {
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
