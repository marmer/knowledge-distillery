// Prüflauf (./brain pruefen): belegte Stellen werden je Lauf einmal gelesen und extrahiert, der Zwischenspeicher
// gilt nur für diesen Lauf (Ticket #132). In-Prozess über die Prüfregeln woertlich und stellen, mit synthetischen
// Excel-Fassungen (Blatt „Kataster“, 7 Zeilen).
import { mock, test } from "node:test";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { type Blatt, xlsx } from "./xlsx.ts";
import { neuesRepo, schreibe } from "./hilfen.ts";
import { adapterFuer } from "../src/auszug/adapter.ts";
import type { Befund, Regel } from "../src/pruefen/regel.ts";
import { stellen } from "../src/pruefen/regeln/stellen.ts";
import { woertlich } from "../src/pruefen/regeln/woertlich.ts";
import { werteAus } from "../src/wiki/auswertung.ts";

const PLAN = "raw/fassungen/plan/plan.xlsx";
/** Der Excel-Adapter, über adapterFuer geholt (der direkte Import ergäbe einen Zirkel mit adapter.ts). */
const xlsxAdapter = adapterFuer(".xlsx")!;

const ziel = (grenze?: unknown) =>
  `---\ntype: ziel\ntitle: Ziel\ndescription: Ziel\nsources: []\n${
    grenze === undefined ? "" : `x-brain-excel-zeilen: ${JSON.stringify(grenze)}\n`
  }generated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\n## Ziel\n\nTest.\n`;

/** Blatt mit Kopfzeile und `n - 1` Datenzeilen (Zeile i: Posten i, Betrag i*10). */
function blatt(name: string, n: number): Blatt {
  const zeilen: Blatt["zeilen"] = [["Posten", "Betrag"]];
  for (let i = 2; i <= n; i++) zeilen.push([`Posten ${i}`, i * 10]);
  return { name, zeilen };
}

/** Seite mit Belegen; `belege` ordnet jede Fußnote einer Stelle des Blatts zu. */
function seite(belege: [string, string][], koerper: string): string {
  const sources = belege
    .map(([id, stelle]) => `  - id: ${id}\n    resource: ${PLAN}\n    x-brain-stelle: ${stelle}`)
    .join("\n");
  return `---\ntype: quelle\ntitle: Plan\ndescription: D\nsources:\n${sources}\ngenerated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\n${koerper}`;
}

/** Ein Prüflauf in-Prozess: woertlich und stellen auf das Wiki unter `wurzel`, Konsolenausgabe unterdrückt. */
async function prueflauf(wurzel: string): Promise<Befund[]> {
  const konsole = mock.method(console, "log", () => {});
  try {
    const regeln: Regel[] = [stellen, woertlich];
    return await werteAus(
      wurzel,
      [],
      regeln.map((regel) => (wiki) => regel.pruefe(wiki)),
    );
  } finally {
    konsole.mock.restore();
  }
}

test("woertlich sollte eine belegte Stelle je Prüflauf nur einmal extrahieren, auch bei vielen Aussagen", async () => {
  const belege = Array.from({ length: 30 }, (_, i) => [`p${i}`, "Blatt Kataster"] as [string, string]);
  const koerper = belege.map(([id], i) => `Betrag ${(i % 6) * 10 + 20} steht dort.[^${id}]`).join("\n\n");
  const repo = neuesRepo({
    [PLAN]: xlsx([blatt("Kataster", 7)]),
    "content/quellen/plan.md": seite(belege, koerper),
  });
  const aufrufe = mock.method(xlsxAdapter, "auszug");

  try {
    const befunde = await prueflauf(repo);

    assert.deepEqual(befunde, []);
    assert.equal(aufrufe.mock.callCount(), 1);
  } finally {
    aufrufe.mock.restore();
  }
});

test("woertlich sollte bei richtigen und falschen Werten genau die falschen melden, identisch in jedem Lauf", async () => {
  const repo = neuesRepo({
    [PLAN]: xlsx([blatt("Kataster", 7)]),
    "content/quellen/plan.md": seite(
      [
        ["ja", "Blatt Kataster"],
        ["nein", "Blatt Kataster"],
        ["zwei", "Blatt Kataster"],
      ],
      "Der Betrag 50 steht dort.[^ja]\n\nDer Betrag 999 steht dort.[^nein]\n\nBetrag 20 und Betrag 888.[^zwei]\n\n" +
        "[^ja]: Plan, Blatt Kataster\n[^nein]: Plan, Blatt Kataster\n[^zwei]: Plan, Blatt Kataster\n",
    ),
  });

  const erster = await prueflauf(repo);
  const zweiter = await prueflauf(repo);

  assert.deepEqual(
    erster.map((b) => [b.regel, b.meldung]),
    [
      ["woertlich", "Beleg nein: „999“ steht nicht wörtlich in der belegten Stelle (Blatt Kataster)"],
      ["woertlich", "Beleg zwei: „888“ steht nicht wörtlich in der belegten Stelle (Blatt Kataster)"],
    ],
  );
  assert.deepEqual(zweiter, erster);
});

test("woertlich sollte in einem zweiten Lauf nach Änderung der Ziel-Seite den neuen Auszug zugrunde legen", async () => {
  const repo = neuesRepo({
    [PLAN]: xlsx([blatt("Kataster", 7)]),
    "content/ziel.md": ziel(3),
    "content/quellen/plan.md": seite(
      [["p", "Blatt Kataster, Zeilen 4–6"]],
      "Der Betrag 50 steht dort.[^p]\n\n[^p]: Plan, Blatt Kataster, Zeilen 4–6\n",
    ),
  });
  assert.deepEqual(await prueflauf(repo), []);

  schreibe(repo, { "content/ziel.md": ziel(100) });

  const befunde = await prueflauf(repo);
  assert.deepEqual(
    befunde.map((b) => b.regel),
    ["stellen"],
    JSON.stringify(befunde),
  );
});

test("werteAus sollte bei unverändertem Inhalt den Cache nutzen und bei Änderung neu rechnen", async () => {
  const repo = neuesRepo({
    [PLAN]: xlsx([blatt("Kataster", 3)]),
    "content/ziel.md": ziel(),
  });
  const auswertungen = [stellen.pruefe, woertlich.pruefe];

  const erster = await werteAus(repo, [], auswertungen, "pruefen");
  const pufferPfad = `${repo}/.brain/werte-aus-puffer.json`;
  assert.ok(existsSync(pufferPfad), "Cache-Datei fehlt");

  const zweiter = await werteAus(repo, [], auswertungen, "pruefen");
  assert.deepEqual(zweiter, erster);

  schreibe(repo, { "content/ziel.md": ziel() + "\nNeu.\n" });
  const dritter = await werteAus(repo, [], auswertungen, "pruefen");
  assert.deepEqual(dritter, erster);
});
