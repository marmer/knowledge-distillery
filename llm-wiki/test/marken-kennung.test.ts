// Kennungen für Marken (Ticket #326): ./brain marken-kennung <art> liefert die nächste
// freie Nummer (W-<nr> für widerspruch, U-<nr> für unbelegt) und hält sie im Markenregister
// (raw/markenregister.json) fest, damit Nummern nie doppelt vergeben oder wiederverwendet
// werden. ./brain pruefen meldet Marken ohne Kennung sowie Kennungen mit abweichendem Titel;
// ./brain aufbereiten fasst Marken gleicher Kennung im Prüfkorb zu einem Eintrag mit allen
// betroffenen Seiten zusammen. Synthetische Seiten, nur über ./brain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gibtEs, lies, neuesRepo, schreibe, brainCli } from "./hilfen.ts";

type Befund = { regel: string; datei: string; meldung: string };

function seite(title: string, text = "Text."): string {
  return `---
type: fachbegriff
title: ${title}
description: Beschreibung von ${title}
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${text}
`;
}

/** Der Markenkopf mit Kennung; ohne Kennung (leerer String) wie bisher. */
function marke(art: "widerspruch" | "unbelegt", kennung: string, titel: string, text = "Eine Seite."): string {
  const prefix = art === "widerspruch" ? "Widerspruch" : "Nicht belegt";
  const kopf = kennung ? `[!${art}] ${kennung} ${prefix}: ${titel}` : `[!${art}] ${prefix}: ${titel}`;
  return `Aussage.\n\n> ${kopf}\n> ${text}`;
}

/** Nur die Befunde der Regel marken-kennung (pruefen meldet sonst auch andere Regel). */
function markenBefunde(repo: string): Befund[] {
  return (JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[]).filter((b) => b.regel === "marken-kennung");
}

test("marken-kennung liefert aufsteigende Nummern je Art und hält sie im Register fest", () => {
  const repo = neuesRepo();

  assert.equal(brainCli(repo, "marken-kennung", "widerspruch").stdout.trim(), "W-1");
  assert.equal(brainCli(repo, "marken-kennung", "widerspruch").stdout.trim(), "W-2");
  assert.equal(brainCli(repo, "marken-kennung", "unbelegt").stdout.trim(), "U-1");

  assert.deepEqual(JSON.parse(lies(repo, "raw/markenregister.json")), { widerspruch: 2, unbelegt: 1 });
});

test("Kennungen werden nie wiederverwendet, auch wenn die Marke verschwunden ist", () => {
  const repo = neuesRepo();
  assert.equal(brainCli(repo, "marken-kennung", "widerspruch").stdout.trim(), "W-1");

  schreibe(repo, { "content/komponenten/a.md": seite("A", marke("widerspruch", "W-1", "Anzahl")) });
  schreibe(repo, { "content/komponenten/a.md": seite("A") }); // Marke aufgelöst und entfernt

  assert.equal(brainCli(repo, "marken-kennung", "widerspruch").stdout.trim(), "W-2");
});

test("eine auf der Seite schon vergebene Kennung wird bei der nächsten Nummer berücksichtigt", () => {
  const repo = neuesRepo({ "content/komponenten/a.md": seite("A", marke("widerspruch", "W-7", "Anzahl")) });

  assert.equal(brainCli(repo, "marken-kennung", "widerspruch").stdout.trim(), "W-8");
});

test("marken-kennung ohne oder mit falscher Art → Abbruch, kein Register", () => {
  const repo = neuesRepo();

  for (const argumente of [
    ["marken-kennung"],
    ["marken-kennung", "fachbegriff"],
    ["marken-kennung", "widerspruch", "x"],
  ]) {
    const r = brainCli(repo, ...argumente);
    assert.notEqual(r.code, 0, argumente.join(" "));
    assert.match(r.stderr, /marken-kennung/, argumente.join(" "));
  }
  assert.equal(gibtEs(repo, "raw/markenregister.json"), false);
});

test("pruefen: Marke ohne Kennung wird gemeldet", () => {
  const repo = neuesRepo({ "content/komponenten/a.md": seite("A", marke("widerspruch", "", "Anzahl")) });

  const befunde = markenBefunde(repo);

  assert.equal(befunde.length, 1);
  assert.equal(befunde[0].datei, "content/komponenten/a.md");
  assert.match(befunde[0].meldung, /ohne Kennung/);
  assert.match(befunde[0].meldung, /marken-kennung widerspruch/);
});

test("pruefen: gleiche Kennung mit abweichendem Titel wird gemeldet", () => {
  const repo = neuesRepo({
    "content/komponenten/a.md": seite("A", marke("widerspruch", "W-1", "Anzahl der Nachbarsysteme")),
    "content/quellen/b.md": seite("B", marke("widerspruch", "W-1", "Andere Zahl")),
  });

  const befunde = markenBefunde(repo);

  assert.equal(befunde.length, 1);
  assert.equal(befunde[0].datei, "content/quellen/b.md");
  assert.match(befunde[0].meldung, /W-1/);
  assert.match(befunde[0].meldung, /Andere Zahl/);
});

test("pruefen: gleiche Kennung mit gleichem Titel über mehrere Seiten ist unauffällig", () => {
  const repo = neuesRepo({
    "content/komponenten/a.md": seite("A", marke("widerspruch", "W-1", "Anzahl der Nachbarsysteme")),
    "content/quellen/b.md": seite("B", marke("widerspruch", "W-1", "Anzahl der Nachbarsysteme")),
  });

  assert.deepEqual(markenBefunde(repo), []);
});

test("pruefen: Kennung mit falschem Buchstaben für die Art wird gemeldet", () => {
  const repo = neuesRepo({
    "content/komponenten/a.md": seite("A", marke("unbelegt", "W-1", "Ablösetermin")),
  });

  const befunde = markenBefunde(repo);

  assert.equal(befunde.length, 1);
  assert.match(befunde[0].meldung, /W-1/);
});

test("aufbereiten: ein Eintrag je Kennung mit allen betroffenen Seiten; ohne Kennung bleibt die bisherige Form", () => {
  const repo = neuesRepo({
    "content/komponenten/a.md": seite(
      "Altsystem",
      marke("widerspruch", "W-1", "Anzahl der Nachbarsysteme", "Workshop A nennt drei Nachbarsysteme."),
    ),
    "content/quellen/b.md": seite(
      "Dokument B",
      marke("widerspruch", "W-1", "Anzahl der Nachbarsysteme", "Dokument B nennt vier Nachbarsysteme."),
    ),
    "content/prozesse/c.md": seite("Ablösung", marke("unbelegt", "", "Ablösetermin", "Termin offen.")),
  });

  brainCli(repo, "aufbereiten");

  const korb = lies(repo, "content/pruefkorb.md");
  assert.match(
    korb,
    /## Widersprüche \(1\)\n\n\* \*\*W-1 – Anzahl der Nachbarsysteme\*\*\n {2}\* \[Altsystem\]\(\/komponenten\/a\.md\) - Workshop A nennt drei Nachbarsysteme\.\n {2}\* \[Dokument B\]\(\/quellen\/b\.md\) - Dokument B nennt vier Nachbarsysteme\./,
  );
  // Ohne Kennung: weiterhin ein eigener Eintrag in bisheriger Form.
  assert.match(
    korb,
    /## Nicht belegt \(1\)\n\n\* \[Ablösung\]\(\/prozesse\/c\.md\) - \*\*Ablösetermin\*\*: Termin offen\./,
  );
});
