// Prüflauf (./brain pruefen): belegte Stellen werden je Lauf einmal gelesen und extrahiert, der Zwischenspeicher
// gilt nur für diesen Lauf (Ticket #132). In-Prozess über die Prüfregeln woertlich und stellen, mit synthetischen
// Excel-Fassungen (Blatt „Kataster“, 7 Zeilen).
import { mock, test } from "node:test";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { type Blatt, xlsx } from "./xlsx.ts";
import { lies, neuesRepo, schreibe, registriereFassungen } from "./hilfen.ts";
import { adapterFuer } from "../src/auszug/adapter.ts";
import type { Befund, Regel, Wiki } from "../src/pruefen/regel.ts";
import type { Auswertung } from "../src/wiki/auswertung.ts";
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
    registriereFassungen(wurzel);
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
  registriereFassungen(repo);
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

/** Vollauf mit Puffer-Namen, Konsolenausgabe unterdrückt. */
async function vollauf(wurzel: string, auswertungen: Auswertung[]): Promise<Befund[]> {
  const konsole = mock.method(console, "log", () => {});
  try {
    return await werteAus(wurzel, [], auswertungen, "pruefen");
  } finally {
    konsole.mock.restore();
  }
}

/** Eine Auswertung je Seite: der Befund-Text ist der Seitentext, Inhaltsänderung ändert den Befund. */
const seitenText: Auswertung = (wiki) => wiki.seiten.map((s) => ({ regel: "test", datei: s.datei, meldung: s.text }));

/** Befund-Liste ohne Puffer (Referenz für den ungepufferten Vollauf). */
async function ungepuffert(wurzel: string, auswertungen: Auswertung[]): Promise<Befund[]> {
  const konsole = mock.method(console, "log", () => {});
  try {
    return await werteAus(wurzel, [], auswertungen);
  } finally {
    konsole.mock.restore();
  }
}

/** Verändert die gepufferten Befunde einer Seite im Puffer (Vergiftung), damit sichtbar wird, was aus dem Puffer kommt. */
function vergifte(repo: string, datei: string, meldung: string): void {
  const puffer = JSON.parse(lies(repo, ".brain/werte-aus-puffer.json"));
  puffer.laeufe.pruefen.seiten[datei].auswertungen[0][0].meldung = meldung;
  schreibe(repo, { ".brain/werte-aus-puffer.json": JSON.stringify(puffer) });
}

test("werteAus sollte bei unverändertem Brain den Vollauf komplett aus dem Seitenpuffer liefern, ohne erneut zu rechnen", async () => {
  const repo = neuesRepo({ "content/a.md": "Alpha\n", "content/b.md": "Beta\n" });
  let aufrufe = 0;
  const zaehlend: Auswertung = (wiki) => {
    aufrufe++;
    return seitenText(wiki);
  };

  const erster = await vollauf(repo, [zaehlend]);
  assert.equal(aufrufe, 1);
  const zweiter = await vollauf(repo, [zaehlend]);

  assert.equal(aufrufe, 1, "Auswertung wurde trotz unverändertem Brain erneut ausgeführt");
  assert.deepEqual(zweiter, erster);
});

test("werteAus sollte nach Änderung einer Seite nur diese und Verweiser neu auswerten, alle übrigen aus dem Puffer", async () => {
  const repo = neuesRepo({
    "content/a.md": "Alpha\n",
    "content/b.md": "Beta mit [Verweis](a.md)\n",
    "content/c.md": "Gamma ohne Verweis\n",
  });

  await vollauf(repo, [seitenText]);
  schreibe(repo, { "content/a.md": "Alpha geändert\n" });
  const zweiter = await vollauf(repo, [seitenText]);

  assert.deepEqual(zweiter, await ungepuffert(repo, [seitenText]), "gepufferter Lauf weicht vom ungepufferten ab");

  vergifte(repo, "content/b.md", "GIFT-B");
  vergifte(repo, "content/c.md", "GIFT-C");
  schreibe(repo, { "content/a.md": "Alpha erneut geändert\n" });
  const dritter = await vollauf(repo, [seitenText]);
  const nachDatei = new Map(dritter.map((f) => [f.datei, f.meldung]));
  assert.equal(nachDatei.get("content/a.md"), "Alpha erneut geändert\n", "geänderte Seite nicht neu gerechnet");
  assert.equal(
    nachDatei.get("content/b.md"),
    "Beta mit [Verweis](a.md)\n",
    "Verweiser auf die geänderte Seite nicht neu gerechnet",
  );
  assert.equal(nachDatei.get("content/c.md"), "GIFT-C", "unbetroffene Seite kam nicht aus dem Puffer");
});

test("werteAus sollte bei mehreren Befunden je Seite die Reihenfolge aus dem Puffer exakt rekonstruieren", async () => {
  const repo = neuesRepo({ "content/a.md": "Alpha\n", "content/b.md": "Beta\n" });
  const doppelt: Auswertung = (wiki) =>
    wiki.seiten.flatMap((s) => [
      { regel: "test", datei: s.datei, meldung: `${s.datei} eins` },
      { regel: "test", datei: s.datei, meldung: `${s.datei} zwei` },
    ]);

  const erster = await vollauf(repo, [doppelt]);
  const zweiter = await vollauf(repo, [doppelt]);

  assert.equal(zweiter.length, 4);
  assert.deepEqual(zweiter, erster);

  schreibe(repo, { "content/a.md": "Alpha geändert\n" });
  const dritter = await vollauf(repo, [doppelt]);
  assert.deepEqual(dritter, await ungepuffert(repo, [doppelt]), "partieller Lauf weicht vom ungepufferten ab");
});

test("werteAus sollte eine kaputte Puffer-Datei verwerfen und den Vollauf neu aufbauen", async () => {
  const repo = neuesRepo({ "content/a.md": "Alpha\n" });
  schreibe(repo, { ".brain/werte-aus-puffer.json": "{ kaputt" });
  let aufrufe = 0;
  const zaehlend: Auswertung = (wiki) => {
    aufrufe++;
    return seitenText(wiki);
  };

  const funde = await vollauf(repo, [zaehlend]);

  assert.equal(aufrufe, 1);
  assert.deepEqual(funde, await ungepuffert(repo, [seitenText]));
  const puffer = JSON.parse(lies(repo, ".brain/werte-aus-puffer.json"));
  assert.equal(puffer.version, 2);
});

test("werteAus sollte einen Puffer mit abweichender Schema-Version verwerfen und neu aufbauen", async () => {
  const repo = neuesRepo({ "content/a.md": "Alpha\n" });
  // Altbestand ohne Versionsfeld (Schema vor Ticket #183).
  schreibe(repo, { ".brain/werte-aus-puffer.json": JSON.stringify({ hash: "abc", laeufe: { pruefen: {} } }) });
  let aufrufe = 0;
  const zaehlend: Auswertung = (wiki) => {
    aufrufe++;
    return seitenText(wiki);
  };

  const funde = await vollauf(repo, [zaehlend]);

  assert.equal(aufrufe, 1, "Puffer mit alter Schema-Version wurde trotzdem gelesen");
  assert.deepEqual(funde, await ungepuffert(repo, [seitenText]));
  const puffer = JSON.parse(lies(repo, ".brain/werte-aus-puffer.json"));
  assert.equal(puffer.version, 2);
});

test("werteAus sollte bei Seitenauswahl keinen Puffer anlegen", async () => {
  const repo = neuesRepo({ "content/a.md": "Alpha\n", "content/b.md": "Beta\n" });
  const konsole = mock.method(console, "log", () => {});
  try {
    const funde = await werteAus(repo, ["content/a.md"], [seitenText], "pruefen");
    assert.deepEqual(
      funde.map((f) => f.datei),
      ["content/a.md"],
    );
  } finally {
    konsole.mock.restore();
  }

  assert.ok(!existsSync(`${repo}/.brain/werte-aus-puffer.json`), "Seitenauswahl legte einen Puffer an");
});

// Seitenweiser Puffer (Ticket #183): Befunde werden pro (Befehl, Auswertung, Seite) gepuffert; nur
// geänderte Seiten und Seiten mit Verweis auf eine geänderte Seite werden neu ausgewertet.

/** Einfache Inhaltsseite ohne Quellen. */
function inhaltsseite(titel: string, koerper: string): string {
  return `---\ntype: antwort\ntitle: ${titel}\ndescription: D\nsources: []\ngenerated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\n${koerper}`;
}

/** Auswertung, die je gesehener Seite einen Befund meldet und die gesehenen Seiten protokolliert. */
function seitenAuswertung(protokoll: string[]): (wiki: Wiki) => Befund[] {
  return (wiki) => {
    const seiten = wiki.seiten.map((s) => s.datei).sort((a, b) => a.localeCompare(b));
    protokoll.push(...seiten);
    return wiki.seiten.map((s) => ({ regel: "seiten", datei: s.datei, meldung: `Seite ${s.datei}` }));
  };
}

async function laufMitPuffer(wurzel: string, auswertungen: ((wiki: Wiki) => Befund[])[]): Promise<Befund[]> {
  const konsole = mock.method(console, "log", () => {});
  try {
    return await werteAus(wurzel, [], auswertungen, "pruefen");
  } finally {
    konsole.mock.restore();
  }
}

test("seitenpuffer sollte bei unverändertem Brain keine Seite neu auswerten", async () => {
  const repo = neuesRepo({
    "content/ziel.md": inhaltsseite("Ziel", "Ziel."),
    "content/a.md": inhaltsseite("A", "Seite A."),
    "content/b.md": inhaltsseite("B", "Seite B mit [Verweis](/a)."),
  });
  const gesehen: string[] = [];
  const auswertung = seitenAuswertung(gesehen);

  const erster = await laufMitPuffer(repo, [auswertung]);
  assert.equal(gesehen.length, 3, "erster Lauf wertet alle Seiten aus");
  const pufferPfad = `${repo}/.brain/werte-aus-puffer.json`;
  assert.ok(existsSync(pufferPfad), "Puffer-Datei fehlt");

  const zweiter = await laufMitPuffer(repo, [auswertung]);
  assert.deepEqual(zweiter, erster, "gepufferter Lauf liefert identische Befunde");
  assert.equal(gesehen.length, 3, "kein erneutes Auswerten bei unverändertem Brain");
});

test("seitenpuffer sollte nach Änderung einer Seite nur diese und Verweisende neu auswerten", async () => {
  const repo = neuesRepo({
    "content/ziel.md": inhaltsseite("Ziel", "Ziel."),
    "content/a.md": inhaltsseite("A", "Seite A."),
    "content/b.md": inhaltsseite("B", "Seite B mit [Verweis](/a)."),
    "content/c.md": inhaltsseite("C", "Seite C ohne Verweis."),
  });
  const auswertung = seitenAuswertung([]);

  await laufMitPuffer(repo, [auswertung]);
  vergifte(repo, "content/b.md", "GIFT-B");
  vergifte(repo, "content/c.md", "GIFT-C");
  vergifte(repo, "content/ziel.md", "GIFT-Z");
  schreibe(repo, { "content/a.md": inhaltsseite("A", "Seite A geändert.") });

  const befunde = await laufMitPuffer(repo, [auswertung]);
  const nachDatei = new Map(befunde.map((f) => [f.datei, f.meldung]));

  assert.equal(befunde.length, 4, "Befunde aller Seiten bleiben erhalten");
  assert.equal(nachDatei.get("content/b.md"), "Seite content/b.md", "Verweisende Seite nicht neu gerechnet");
  assert.equal(nachDatei.get("content/c.md"), "GIFT-C", "unbetroffene Seite kam nicht aus dem Puffer");
  assert.equal(nachDatei.get("content/ziel.md"), "GIFT-Z", "unbetroffene Seite kam nicht aus dem Puffer");
});

test("seitenpuffer sollte eine kaputte Puffer-Datei ignorieren und neu rechnen", async () => {
  const repo = neuesRepo({ "content/ziel.md": inhaltsseite("Ziel", "Ziel.") });
  const gesehen: string[] = [];
  const auswertung = seitenAuswertung(gesehen);

  const erster = await laufMitPuffer(repo, [auswertung]);
  schreibe(repo, { ".brain/werte-aus-puffer.json": "{ kaputt" });
  const zweiter = await laufMitPuffer(repo, [auswertung]);

  assert.deepEqual(zweiter, erster, "nach kaputter Puffer-Datei identische Befunde durch Neuberechnung");
  assert.equal(gesehen.length, 2, "Seite wurde erneut ausgewertet");
});
