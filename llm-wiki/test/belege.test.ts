// Belegprüfung in `./brain pruefen`: Fußnote ↔ sources[].id, Stelle im Auszug, wörtliche Übereinstimmung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { neuesRepo, brainCli, schreibe, registriereFassungen } from "./hilfen.ts";
import { aufbereiten } from "../src/befehle/aufbereiten.ts";
import { REGELN } from "../src/pruefen/regeln/index.ts";
import { werteAus } from "../src/wiki/auswertung.ts";
import { belegeAufFassungen } from "../src/wiki/belege.ts";
import {
  type Fassung,
  type Quelle,
  externerOrt,
  ladeRegister,
  pruefsumme,
  speichereRegister,
} from "../src/quellen/register.ts";

type Befund = { regel: string; datei: string; meldung: string };

const FASSUNG = "raw/fassungen/workshop/abc123def456.md";

/** Synthetische Quelle: Auszug hat die Stellen Abschnitt 1, 1.1, 1.2 und 2. */
const QUELLE = `# Termine

Der Workshop fand am 12.03.2026 statt.

## Teilnehmende

Es nahmen 14 Personen teil.

## Ziele

Leitsatz: „Wissen vor Werkzeug“.

# Systeme

Es gibt 3 Systeme.

# Monolith

Das DeploymentMonolith wurde aufgeteilt.
`;

type Beleg = { id: string; stelle?: string; resource?: string };

function seite(belege: Beleg[], koerper: string): string {
  const sources = belege
    .map(
      (b) =>
        `  - id: ${b.id}\n    resource: ${b.resource ?? FASSUNG}` +
        (b.stelle === undefined ? "" : `\n    x-brain-stelle: ${b.stelle}`),
    )
    .join("\n");
  return `---
type: quelle
title: Workshop
description: Eine Beispielquelle
sources:
${sources}
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${koerper}`;
}

/** Repo mit einer Seite, aufbereitet; liefert die Befunde der Belegregeln. */
/**
 * Befunde wie `./brain pruefen`, aber im selben Prozess: jeder CLI-Aufruf startet Node samt allen Modulen neu und kostet
 * Sekunden; je Mutante laufen diese Tests neu (ADR 0011), der Mutationslauf hätte sonst über 90 Minuten.
 */
async function pruefe(belege: Beleg[], koerper: string): Promise<Befund[]> {
  const repo = neuesRepo({ [FASSUNG]: QUELLE, "content/quellen/workshop.md": seite(belege, koerper) });
  registriereFassungen(repo);
  aufbereiten(repo, []);
  return werteAus(
    repo,
    [],
    REGELN.map((regel) => (wiki) => regel.pruefe(wiki)),
  );
}

test("korrekt belegte Seite (Stelle mit Titel, Unterabschnitte, Zahlen, Datum, Zitat) → keine Befunde", async () => {
  const liste = await pruefe(
    [
      { id: "ws-termin", stelle: "Abschnitt 1 – Termine" },
      { id: "ws-ziel", stelle: "Abschnitt 1.2" },
      { id: "ws-systeme", stelle: "Abschnitt 2" },
    ],
    `Am 12.03.2026 kamen 14 Personen zum Workshop.[^ws-termin] Der Leitsatz lautet „Wissen vor Werkzeug“.[^ws-ziel]

| Thema | Stand |
|---|---|
| Systeme | 3 Systeme[^ws-systeme] |

[^ws-termin]: Workshop, Abschnitt 1 – Termine
[^ws-ziel]: Workshop, Abschnitt 1.2 – Ziele
[^ws-systeme]: Workshop, Abschnitt 2 – Systeme
`,
  );

  assert.deepEqual(liste, []);
});

test("Stelle fehlt im Auszug der belegten Fassung → ein Befund stellen", async () => {
  const liste = await pruefe(
    [{ id: "ws-1", stelle: "Abschnitt 7" }],
    "Es gab einen Workshop.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 7\n",
  );

  assert.deepEqual(
    liste.map((b) => b.regel),
    ["stellen"],
  );
  assert.match(liste[0].meldung, /ws-1/);
  assert.match(liste[0].meldung, /Abschnitt 7/);
});

test("Beleg auf eine Fassung ohne x-brain-stelle → ein Befund stellen", async () => {
  const liste = await pruefe([{ id: "ws-1" }], "Es gab einen Workshop.[^ws-1]\n\n[^ws-1]: Workshop\n");

  assert.deepEqual(
    liste.map((b) => b.regel),
    ["stellen"],
  );
  assert.match(liste[0].meldung, /x-brain-stelle/);
});

for (const [fall, aussage, fremd] of [
  ["Zahl", "Es nahmen 15 Personen teil.", "15"],
  ["Datum", "Der Workshop fand am 13.03.2026 statt.", "13.03.2026"],
  ["Zitat", "Leitsatz: „Wissen statt Werkzeug“.", "Wissen statt Werkzeug"],
  ["Zahl aus einer anderen Stelle", "Es gibt 3 Systeme.", "3"],
]) {
  test(`${fall} nicht wörtlich in der belegten Stelle → ein Befund woertlich`, async () => {
    const liste = await pruefe(
      [
        { id: "ws-gut", stelle: "Abschnitt 1" },
        { id: "ws-1", stelle: "Abschnitt 1" },
      ],
      `Am 12.03.2026 war Workshop.[^ws-gut] ${aussage}[^ws-1]\n\n[^ws-gut]: Workshop, Abschnitt 1\n[^ws-1]: Workshop, Abschnitt 1\n`,
    );

    assert.deepEqual(
      liste.map((b) => b.regel),
      ["woertlich"],
      JSON.stringify(liste),
    );
    assert.match(liste[0].meldung, /ws-1/);
    assert.ok(liste[0].meldung.includes(fremd), liste[0].meldung);
  });
}

test("Markenkopf zählt nicht als Aussage: die Nummer der Kennung wird nicht geprüft, der Markentext schon", async () => {
  const marke = (text: string) =>
    pruefe(
      [{ id: "ws-termin", stelle: "Abschnitt 1" }],
      `> [!widerspruch] W-7 Widerspruch: Anzahl der Nachbarsysteme\n> ${text}[^ws-termin]\n\n[^ws-termin]: Workshop, Abschnitt 1\n`,
    );

  // Die 7 aus der Kennung W-7 steht nicht in der Stelle und darf trotzdem keinen Befund geben.
  assert.deepEqual(await marke("Workshop A nennt drei Nachbarsysteme."), []);
  // Eine Zahl im Markentext selbst wird geprüft: 17 steht in keiner Stelle der Quelle.
  const mitZahl = await marke("Workshop A nennt 17 Nachbarsysteme.");
  assert.deepEqual(
    mitZahl.map((b) => b.regel),
    ["woertlich"],
    JSON.stringify(mitZahl),
  );
  assert.match(mitZahl[0].meldung, /17/);
});

test("Fußnote ohne passende sources[].id → ein Befund fussnoten", async () => {
  const liste = await pruefe(
    [{ id: "ws-1", stelle: "Abschnitt 1" }],
    "Es gab einen Workshop.[^ws-1] Er war gut.[^ws-9]\n\n[^ws-1]: Workshop, Abschnitt 1\n[^ws-9]: Workshop\n",
  );

  assert.deepEqual(
    liste.map((b) => [b.regel, b.datei]),
    [["fussnoten", "content/quellen/workshop.md"]],
  );
  assert.match(liste[0].meldung, /ws-9/);
});

test("Fußnote ohne Definition und ohne sources[].id → ein Befund fussnoten", async () => {
  const liste = await pruefe(
    [{ id: "ws-1", stelle: "Abschnitt 1" }],
    "Es gab einen Workshop.[^ws-1] Er war gut.[^ws-fehlt]\n\n[^ws-1]: Workshop, Abschnitt 1\n",
  );

  assert.deepEqual(
    liste.map((b) => b.regel),
    ["fussnoten"],
  );
  assert.match(liste[0].meldung, /ws-fehlt/);
});

for (const [fall, richtig, falsch] of [
  ["deutsche Anführungszeichen", "„Wissen vor Werkzeug“", "„Wissen statt Werkzeug“"],
  ["englische Anführungszeichen", "“Wissen vor Werkzeug”", "“Wissen statt Werkzeug”"],
  ["französische Anführungszeichen", "»Wissen vor Werkzeug«", "»Wissen statt Werkzeug«"],
  ["gerade Anführungszeichen", '"Wissen vor Werkzeug"', '"Wissen statt Werkzeug"'],
  ["gemischte Anführungszeichen „”", "„Wissen vor Werkzeug”", "„Wissen statt Werkzeug”"],
]) {
  test(`Zitat in ${fall} wird wörtlich geprüft: richtig keine Befunde, falsch ein Befund woertlich`, async () => {
    const belege = [{ id: "ws-1", stelle: "Abschnitt 1.2" }];
    const kopf = "[^ws-1]: Workshop, Abschnitt 1.2\n";

    assert.deepEqual(await pruefe(belege, `Leitsatz: ${richtig}.[^ws-1]\n\n${kopf}`), []);
    const liste = await pruefe(belege, `Leitsatz: ${falsch}.[^ws-1]\n\n${kopf}`);
    assert.deepEqual(
      liste.map((b) => b.regel),
      ["woertlich"],
      JSON.stringify(liste),
    );
  });
}

test("Zitat ohne schließendes Anführungszeichen zählt nicht als Zitat, seine Zahlen werden geprüft", async () => {
  const liste = await pruefe(
    [{ id: "ws-1", stelle: "Abschnitt 1.2" }],
    "Leitsatz: „Wissen vor Werkzeug, 17 Dinge.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 1.2\n",
  );

  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich"],
    JSON.stringify(liste),
  );
  assert.match(liste[0].meldung, /17/);
});

test("mehrere Zitate in einer Aussage werden einzeln geprüft, auch nach einem offenen Anführungszeichen", async () => {
  const liste = await pruefe(
    [{ id: "ws-1", stelle: "Abschnitt 1.2" }],
    "„Offen „Wissen vor Werkzeug“ und „Wissen statt Werkzeug“.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 1.2\n",
  );

  // Das erste „ umfasst das innere „ (wie bisher): zwei Zitate, beide nicht in der Stelle.
  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich", "woertlich"],
    JSON.stringify(liste),
  );
  assert.match(liste[1].meldung, /Wissen statt Werkzeug/);
});

test("woertlich sollte eine Belegstelle, die sich nicht lesen lässt, nicht als Wortlaut-Befund melden", async () => {
  const repo = neuesRepo({
    [FASSUNG]: QUELLE,
    "raw/fassungen/workshop/kaputt.pptx": "kein PowerPoint-Paket",
    "content/quellen/workshop.md": seite(
      [{ id: "ws-kaputt", stelle: "Abschnitt 1", resource: "raw/fassungen/workshop/kaputt.pptx" }],
      "Es nahmen 14 Personen teil.[^ws-kaputt]\n\n[^ws-kaputt]: Workshop, Abschnitt 1\n",
    ),
  });
  registriereFassungen(repo); // ohne Register-Eintrag fällt der Beleg am Lese-Seam weg (Ticket #203)
  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  const liste = JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[];

  assert.ok(!liste.some((b) => b.regel === "woertlich"), JSON.stringify(liste));
  assert.ok(
    liste.some((b) => b.regel === "stellen"),
    JSON.stringify(liste),
  );
});

test("woertlich sollte eine Zahl als belegt werten, wenn sie in einer von zwei direkt folgenden Fußnoten steht, und sonst melden", async () => {
  const belege = [
    { id: "ws-1", stelle: "Abschnitt 1.1" },
    { id: "ws-2", stelle: "Abschnitt 2" },
  ];
  const kopf = "[^ws-1]: Workshop, Abschnitt 1.1\n[^ws-2]: Workshop, Abschnitt 2\n";

  assert.deepEqual(await pruefe(belege, `Es gab 3 Systeme.[^ws-1][^ws-2]\n\n${kopf}`), []);
  const liste = await pruefe(belege, `Es gab 99 Systeme.[^ws-1][^ws-2]\n\n${kopf}`);
  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich"],
  );
});

test("woertlich sollte Text zwischen zwei Fußnoten als eigene Aussage prüfen, die Zahl danach gegen ihre Stelle", async () => {
  const belege = [
    { id: "ws-1", stelle: "Abschnitt 1.1" },
    { id: "ws-2", stelle: "Abschnitt 2" },
  ];
  const kopf = "[^ws-1]: Workshop, Abschnitt 1.1\n[^ws-2]: Workshop, Abschnitt 2\n";

  const liste = await pruefe(belege, `Es nahmen 14 Personen teil.[^ws-1] Es gibt 99 Systeme.[^ws-2]\n\n${kopf}`);

  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich"],
  );
  assert.match(liste[0].meldung, /99/);
});

test("woertlich sollte eine Zahl als belegt werten, wenn sie nur in der zweiten von zwei direkt folgenden Fußnoten steht", async () => {
  const belege = [
    { id: "ws-kurz", stelle: "Abschnitt 1.1" },
    { id: "ws-sys", stelle: "Abschnitt 2" },
  ];
  const kopf = "[^ws-kurz]: Workshop, Abschnitt 1.1\n[^ws-sys]: Workshop, Abschnitt 2\n";

  assert.deepEqual(await pruefe(belege, `Es gab 3 Systeme.[^ws-kurz][^ws-sys]\n\n${kopf}`), []);
  const liste = await pruefe(belege, `Es gab 99 Systeme.[^ws-kurz][^ws-sys]\n\n${kopf}`);
  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich"],
  );
});

test("woertlich sollte Leerraum zwischen zwei Fußnoten als keinen Text werten und die Fußnoten zu einer Aussage zählen", async () => {
  const belege = [
    { id: "ws-kurz", stelle: "Abschnitt 1.1" },
    { id: "ws-sys", stelle: "Abschnitt 2" },
  ];
  const kopf = "[^ws-kurz]: Workshop, Abschnitt 1.1\n[^ws-sys]: Workshop, Abschnitt 2\n";

  assert.deepEqual(await pruefe(belege, `Es gab 3 Systeme.[^ws-kurz] [^ws-sys]\n\n${kopf}`), []);
});

test("woertlich sollte den Kopf einer Marke nur am Anfang der Aussage als Kennung lesen, eine Marke mitten im Text prüft ihre Zahl", async () => {
  const belege = [{ id: "ws-termin", stelle: "Abschnitt 1.1" }];
  const kopf = "[^ws-termin]: Workshop, Abschnitt 1.1\n";

  const liste = await pruefe(belege, `Die Lage ist klar [!unbelegt] U-3 laut Bericht.[^ws-termin]\n\n${kopf}`);
  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich"],
  );
  assert.match(liste[0].meldung, /„3“/);
});

test("woertlich sollte Leerraum zwischen Marke und Kennung beliebig lang als Kopf entfernen", async () => {
  const belege = [{ id: "ws-termin", stelle: "Abschnitt 1.1" }];
  const kopf = "[^ws-termin]: Workshop, Abschnitt 1.1\n";

  assert.deepEqual(await pruefe(belege, `[!unbelegt]  U-3 Es nahmen 14 Personen teil.[^ws-termin]\n\n${kopf}`), []);
});

test("woertlich sollte eine zweistellige Kennung ganz als Kopf entfernen und nicht ihre Ziffern prüfen", async () => {
  const belege = [{ id: "ws-termin", stelle: "Abschnitt 1.1" }];
  const kopf = "[^ws-termin]: Workshop, Abschnitt 1.1\n";

  assert.deepEqual(await pruefe(belege, `[!unbelegt] U-12 Es nahmen 14 Personen teil.[^ws-termin]\n\n${kopf}`), []);
});

test("woertlich sollte eine Zahl direkt nach der Marke ganz prüfen, nicht die Marke als Zeichen abtrennen", async () => {
  const belege = [{ id: "ws-termin", stelle: "Abschnitt 1.1" }];
  const kopf = "[^ws-termin]: Workshop, Abschnitt 1.1\n";

  const liste = await pruefe(belege, `[!unbelegt]12 Tage nach der Sitzung.[^ws-termin]\n\n${kopf}`);
  assert.equal(liste.length, 1);
  assert.match(liste[0].meldung, /„12“/);
});

test("woertlich sollte eine Fußnote mit Großbuchstaben in der Kennung über ihre Schreibweise finden und den Wert melden", async () => {
  const liste = await pruefe(
    [{ id: "WS-1", stelle: "Abschnitt 2" }],
    "Es gibt 99 Systeme.[^WS-1]\n\n[^WS-1]: Workshop, Abschnitt 2\n",
  );

  const wortlaut = liste.filter((b) => b.regel === "woertlich");
  assert.equal(wortlaut.length, 1, JSON.stringify(liste));
  assert.match(wortlaut[0].meldung, /WS-1/);
  assert.match(wortlaut[0].meldung, /„99“/);
});

test("woertlich sollte eine Aussage mit einer Fußnote ohne Quelleneintrag prüfen und die belegte Stelle nennen", async () => {
  const liste = await pruefe(
    [{ id: "ws-1", stelle: "Abschnitt 2" }],
    "Es gibt 99 Systeme.[^ws-1][^ws-ohne]\n\n[^ws-1]: Workshop, Abschnitt 2\n[^ws-ohne]: Ohne Quelle\n",
  );

  const wortlaut = liste.filter((b) => b.regel === "woertlich");
  assert.equal(wortlaut.length, 1, JSON.stringify(liste));
  assert.match(wortlaut[0].meldung, /\(Abschnitt 2\)/);
});

test("woertlich sollte eine Zahl im Code-Abschnitt einer Aussage prüfen", async () => {
  const belege = [{ id: "ws-1", stelle: "Abschnitt 2" }];
  const kopf = "[^ws-1]: Workshop, Abschnitt 2\n";

  assert.deepEqual(await pruefe(belege, `Es gibt \`3\` Systeme.[^ws-1]\n\n${kopf}`), []);
  const liste = await pruefe(belege, `Es gibt \`99\` Systeme.[^ws-1]\n\n${kopf}`);
  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich"],
    JSON.stringify(liste),
  );
  assert.match(liste[0].meldung, /„99“/);
});

test("woertlich sollte eine Aussage mit Bild oder hartem Zeilenumbruch ohne Abbruch prüfen", async () => {
  const belege = [{ id: "ws-1", stelle: "Abschnitt 2" }];
  const kopf = "[^ws-1]: Workshop, Abschnitt 2\n";

  const bild = await pruefe(belege, `Es gibt 3 Systeme ![Plan](plan.png) hier.[^ws-1]\n\n${kopf}`);
  const umbruch = await pruefe(belege, `Es gibt 3\\\nSysteme.[^ws-1]\n\n${kopf}`);
  assert.deepEqual(
    bild.filter((b) => b.regel === "woertlich"),
    [],
    JSON.stringify(bild),
  );
  assert.deepEqual(
    umbruch.filter((b) => b.regel === "woertlich"),
    [],
    JSON.stringify(umbruch),
  );
});

test("woertlich sollte die Seite index.md nicht prüfen", async () => {
  const repo = neuesRepo({ [FASSUNG]: QUELLE });
  aufbereiten(repo, []);
  // Nach dem Aufbereiten schreiben: aufbereiten erzeugt index.md selbst.
  schreibe(repo, {
    "content/index.md": seite(
      [{ id: "ws-1", stelle: "Abschnitt 2" }],
      "Es gibt 99 Systeme.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 2\n",
    ),
  });

  const befunde = await werteAus(
    repo,
    [],
    REGELN.map((regel) => (wiki) => regel.pruefe(wiki)),
  );
  assert.deepEqual(
    befunde.filter((b) => b.regel === "woertlich"),
    [],
    JSON.stringify(befunde),
  );
});

test("woertlich sollte eine Seite ohne Frontmatter ohne Befund übergehen, ohne abzubrechen", async () => {
  const repo = neuesRepo({
    [FASSUNG]: QUELLE,
    "content/ohne.md": "Es gibt 99 Systeme.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 2\n",
  });
  aufbereiten(repo, []);

  const befunde = await werteAus(
    repo,
    [],
    REGELN.map((regel) => (wiki) => regel.pruefe(wiki)),
  );
  assert.deepEqual(
    befunde.filter((b) => b.regel === "woertlich"),
    [],
    JSON.stringify(befunde),
  );
});

test("woertlich sollte Zahlen in Listenpunkten nur dem Absatz zuordnen, der eine Fußnote trägt", async () => {
  const belege = [{ id: "ws-1", stelle: "Abschnitt 2" }];
  const kopf = "[^ws-1]: Workshop, Abschnitt 2\n";

  assert.deepEqual(await pruefe(belege, `- Ohne Beleg steht 99 hier.\n- Es gibt 3 Systeme.[^ws-1]\n\n${kopf}`), []);
});

test("woertlich sollte eine Zahl in einem HTML-Attribut einer Aussage nicht prüfen", async () => {
  const belege = [{ id: "ws-1", stelle: "Abschnitt 2" }];
  const kopf = "[^ws-1]: Workshop, Abschnitt 2\n";

  assert.deepEqual(await pruefe(belege, `Es gibt 3 Systeme<span data-n="99"></span>.[^ws-1]\n\n${kopf}`), []);
});

test("woertlich sollte Zitate direkt nebeneinander einzeln prüfen und ein leeres Anführungspaar überspringen", async () => {
  const belege = [{ id: "ws-1", stelle: "Abschnitt 1.2" }];
  const kopf = "[^ws-1]: Workshop, Abschnitt 1.2\n";

  const nebeneinander = await pruefe(belege, `„Wissen vor Werkzeug“„Wissen statt Werkzeug“.[^ws-1]\n\n${kopf}`);
  assert.deepEqual(
    nebeneinander.map((b) => b.regel),
    ["woertlich"],
    JSON.stringify(nebeneinander),
  );
  assert.match(nebeneinander[0].meldung, /„Wissen statt Werkzeug“ steht/);

  const leer = await pruefe(belege, `""Wissen statt Werkzeug".[^ws-1]\n\n${kopf}`);
  assert.deepEqual(
    leer.map((b) => b.regel),
    ["woertlich"],
    JSON.stringify(leer),
  );
});

test("woertlich sollte ein Zitat mit seinem Wortlaut melden, eine Ziffer an seinem Ende mitprüfen und Zahlen außerhalb weiter prüfen", async () => {
  const liste = await pruefe(
    [{ id: "ws-1", stelle: "Abschnitt 2" }],
    "Leitsatz: „Wissen statt Werkzeug 99“ und 98 Systeme.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 2\n",
  );

  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich", "woertlich"],
    JSON.stringify(liste),
  );
  assert.match(liste[0].meldung, /„Wissen statt Werkzeug 99“ steht nicht/);
  assert.match(liste[1].meldung, /„98“/);
});

test("woertlich sollte zwei gerade Anführungspaare mit Text dazwischen als zwei Zitate prüfen, nicht den Text dazwischen", async () => {
  const belege = [{ id: "ws-1", stelle: "Abschnitt 1.2" }];
  const kopf = "[^ws-1]: Workshop, Abschnitt 1.2\n";

  assert.deepEqual(await pruefe(belege, `"Wissen vor Werkzeug" und "Wissen vor Werkzeug".[^ws-1]\n\n${kopf}`), []);
});

test("woertlich sollte eine Kennung am Anfang einer Aussage auch vor Satzzeichen als Kopf entfernen und Zahlen danach prüfen", async () => {
  const belege = [{ id: "ws-1", stelle: "Abschnitt 1.1" }];
  const kopf = "[^ws-1]: Workshop, Abschnitt 1.1\n";

  assert.deepEqual(await pruefe(belege, `[!unbelegt] U-3. Es nahmen 14 Personen teil.[^ws-1]\n\n${kopf}`), []);
  const liste = await pruefe(belege, `[!unbelegt] U-3,7 Es nahmen 14 Personen teil.[^ws-1]\n\n${kopf}`);
  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich"],
    JSON.stringify(liste),
  );
  assert.match(liste[0].meldung, /„7“/);
});

test("woertlich sollte Zahlen aus Codeblöcken der belegten Stelle finden", async () => {
  const fassung = "raw/fassungen/workshop/fed987cba654.md";
  const repo = neuesRepo({
    [fassung]: "# Technik\n\n```\nVersion 42\n```\n",
    "content/quellen/technik.md": seite(
      [{ id: "ws-1", stelle: "Abschnitt 1", resource: fassung }],
      "Die Version 42 gilt.[^ws-1]\n\n[^ws-1]: Technik, Abschnitt 1\n",
    ),
  });
  aufbereiten(repo, []);

  const befunde = await werteAus(
    repo,
    [],
    REGELN.map((regel) => (wiki) => regel.pruefe(wiki)),
  );
  assert.deepEqual(
    befunde.filter((b) => b.regel === "woertlich"),
    [],
    JSON.stringify(befunde),
  );
});

test("woertlich sollte Zeilenumbrüche und Mehrfach-Leerraum in der belegten Stelle wie einen Leerraum werten", async () => {
  const fassung = "raw/fassungen/workshop/fed987cba654.md";
  const repo = neuesRepo({
    [fassung]: "# Leitsatz\n\nWissen vor\nWerkzeug   und  Mut.\n",
    "content/quellen/leitsatz.md": seite(
      [{ id: "ws-1", stelle: "Abschnitt 1", resource: fassung }],
      "Leitsatz: „Wissen vor Werkzeug und Mut“.[^ws-1]\n\n[^ws-1]: Leitsatz, Abschnitt 1\n",
    ),
  });
  aufbereiten(repo, []);

  const befunde = await werteAus(
    repo,
    [],
    REGELN.map((regel) => (wiki) => regel.pruefe(wiki)),
  );
  assert.deepEqual(
    befunde.filter((b) => b.regel === "woertlich"),
    [],
    JSON.stringify(befunde),
  );
});

test("woertlich sollte bei silbengetrennter Stelle ein Zitat mit Bindestrich finden", async () => {
  const belege = [{ id: "ws-mono", stelle: "Abschnitt 3" }];
  const kopf = "[^ws-mono]: Workshop, Abschnitt 3\n";

  assert.deepEqual(await pruefe(belege, `„Deployment-Monolith“ wurde aufgeteilt.[^ws-mono]\n\n${kopf}`), []);
});

test("woertlich sollte bei silbengetrennter Stelle ein geändertes Wort weiterhin melden", async () => {
  const liste = await pruefe(
    [{ id: "ws-mono", stelle: "Abschnitt 3" }],
    `„Deployment-Farm“ wurde aufgeteilt.[^ws-mono]\n\n[^ws-mono]: Workshop, Abschnitt 3\n`,
  );
  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich"],
    JSON.stringify(liste),
  );
});

test("woertlich sollte bei silbengetrennter Stelle falsche Großschreibung weiterhin melden", async () => {
  const liste = await pruefe(
    [{ id: "ws-mono", stelle: "Abschnitt 3" }],
    `„deployment-monolith“ wurde aufgeteilt.[^ws-mono]\n\n[^ws-mono]: Workshop, Abschnitt 3\n`,
  );
  assert.deepEqual(
    liste.map((b) => b.regel),
    ["woertlich"],
    JSON.stringify(liste),
  );
});

test("woertlich sollte bei vielen Seiten jede Seite genau einmal prüfen", async () => {
  const seiten = 25;
  const dateien: Record<string, string> = { [FASSUNG]: QUELLE };
  for (let i = 1; i <= seiten; i++) {
    dateien[`content/quellen/quelle-${i}.md`] = seite(
      [{ id: "ws-1", stelle: "Abschnitt 1" }],
      `Falsch: 99 Dinge.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 1\n`,
    );
  }
  const repo = neuesRepo(dateien);
  registriereFassungen(repo);
  aufbereiten(repo, []);
  const befunde = await werteAus(
    repo,
    [],
    REGELN.map((regel) => (wiki) => regel.pruefe(wiki)),
  );
  const woertlichBefunde = befunde.filter((b) => b.regel === "woertlich");
  assert.equal(woertlichBefunde.length, seiten);
  const erwartet = Array.from({ length: seiten }, (_, i) => `content/quellen/quelle-${i + 1}.md`).sort();
  assert.deepEqual(
    woertlichBefunde.map((b) => b.datei),
    erwartet,
  );
});

/** Externe Quelle mit referenz-Fassung (Spec #195): Bytes liegen nur im externen Original, nicht in raw/. */
function externeReferenzFassung(repo: string, inhalt: string): { fassung: string; original: string } {
  const ordner = mkdtempSync(join(tmpdir(), "belege-extern-"));
  const original = join(ordner, "notiz.md");
  writeFileSync(original, inhalt);
  schreibe(repo, { ".local/externe-quellen.txt": `ablage ${ordner}\n` });
  const summe = pruefsumme(inhalt);
  const fassung: Fassung = {
    pruefsumme: summe,
    datei: `raw/fassungen/externes/${summe.slice(0, 12)}.md`,
    erkannt: "2026-03-12T10:00:00.000Z",
    ablage: "referenz",
  };
  const quelle: Quelle = {
    id: "externes",
    pfad: externerOrt("ablage", pruefsumme("notiz.md").slice(0, 12)),
    fassungen: [fassung],
  };
  speichereRegister(repo, { quellen: [quelle] });
  return { fassung: fassung.datei, original };
}

test("belegeAufFassungen sollte einen Beleg auf eine erreichbare Referenz-Fassung ohne Bytes in raw/ übernehmen", () => {
  const repo = neuesRepo();
  const { fassung } = externeReferenzFassung(repo, QUELLE);

  const belege = belegeAufFassungen(repo, ladeRegister(repo), [
    { id: "ws-1", resource: `/${fassung}`, "x-brain-stelle": "Abschnitt 1" },
  ]);

  assert.deepEqual(
    belege.map((b) => [b.id, b.resource, b.stelle]),
    [["ws-1", `/${fassung}`, "Abschnitt 1"]],
  );
});

test("belegeAufFassungen sollte einen Beleg auf eine nicht erreichbare Referenz-Fassung weiterhin falllassen", () => {
  const repo = neuesRepo();
  const { fassung, original } = externeReferenzFassung(repo, QUELLE);
  rmSync(original); // externes Original nicht mehr erreichbar

  const belege = belegeAufFassungen(repo, ladeRegister(repo), [
    { id: "ws-1", resource: `/${fassung}`, "x-brain-stelle": "Abschnitt 1" },
  ]);

  assert.deepEqual(belege, []);
});

/** Befunde aller Regeln für eine Seite mit einem Beleg auf die externe Referenz-Fassung. */
async function pruefeExtern(belege: Beleg[], koerper: string, originalWeg?: (original: string) => void) {
  const repo = neuesRepo();
  const { fassung, original } = externeReferenzFassung(repo, QUELLE);
  originalWeg?.(original);
  schreibe(repo, {
    "content/quellen/workshop.md": seite(
      belege.map((b) => ({ ...b, resource: b.resource ?? fassung })),
      koerper,
    ),
  });
  aufbereiten(repo, []);
  return werteAus(
    repo,
    [],
    REGELN.map((regel) => (wiki) => regel.pruefe(wiki)),
  );
}

test("stellen sollte einen Beleg auf eine erreichbare Referenz-Fassung prüfen statt ihn fallenzulassen", async () => {
  const liste = await pruefeExtern(
    [{ id: "ws-1", stelle: "Abschnitt 7" }],
    "Es gab einen Workshop.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 7\n",
  );

  const stellen = liste.filter((b) => b.regel === "stellen");
  assert.equal(stellen.length, 1, JSON.stringify(liste));
  assert.match(stellen[0].meldung, /ws-1/);
  assert.match(stellen[0].meldung, /Abschnitt 7/);
});

test("woertlich sollte einen Beleg auf eine erreichbare Referenz-Fassung wörtlich prüfen statt ihn fallenzulassen", async () => {
  const liste = await pruefeExtern(
    [{ id: "ws-1", stelle: "Abschnitt 1" }],
    "Es nahmen 15 Personen teil.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 1\n",
  );

  const woertlich = liste.filter((b) => b.regel === "woertlich");
  assert.equal(woertlich.length, 1, JSON.stringify(liste));
  assert.match(woertlich[0].meldung, /ws-1/);
  assert.match(woertlich[0].meldung, /15/);
});

test("stellen und woertlich sollten einen Beleg auf eine nicht erreichbare Referenz-Fassung falllassen und quellen-pfade ihn melden", async () => {
  const liste = await pruefeExtern(
    [{ id: "ws-1", stelle: "Abschnitt 7" }],
    "Es nahmen 15 Personen teil.[^ws-1]\n\n[^ws-1]: Workshop, Abschnitt 7\n",
    (original) => rmSync(original),
  );

  assert.deepEqual(
    liste.filter((b) => b.regel === "stellen" || b.regel === "woertlich"),
    [],
    JSON.stringify(liste),
  );
  const pfade = liste.filter((b) => b.regel === "quellen-pfade");
  assert.equal(pfade.length, 1, JSON.stringify(liste));
  assert.match(pfade[0].meldung, /nicht auflösbar/);
});
