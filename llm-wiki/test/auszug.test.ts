import { test } from "node:test";
import assert from "node:assert/strict";
import { docx } from "./docx.ts";
import { xlsx } from "./xlsx.ts";
import { lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

const QUELLE = `Vorbemerkung ohne Überschrift.

# Workshop

Einleitung.

## Ziele

- Ziel A

\`\`\`
# kein Abschnitt, nur Code
\`\`\`

## Termine

Am 3. März.
`;

function fassungVon(repo: string): string {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  return e.fassung;
}

test("auszug einer Markdown-Fassung → Pfad zu Auszug mit Stellenmarken je Abschnitt", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const pfad = r.stdout.trim();
  assert.match(pfad, /^\.brain\/auszuege\/workshop\/[0-9a-f]{12}\.md$/);
  const text = lies(repo, pfad);
  const marken = text.match(/^\[Stelle: .*\]$/gm);
  assert.deepEqual(marken, [
    "[Stelle: Abschnitt 0]",
    "[Stelle: Abschnitt 1 – Workshop]",
    "[Stelle: Abschnitt 1.1 – Ziele]",
    "[Stelle: Abschnitt 1.2 – Termine]",
  ]);
  assert.ok(text.indexOf("[Stelle: Abschnitt 1.2 – Termine]") < text.indexOf("Am 3. März."));
  assert.ok(text.includes("# kein Abschnitt, nur Code"));
});

test("auszug mit Quellen-Kennung statt Fassung → Auszug der neuesten Fassung", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  const fassung = fassungVon(repo);

  const perId = brainCli(repo, "auszug", "workshop").stdout;

  assert.equal(perId, brainCli(repo, "auszug", fassung).stdout);
});

test("auszug wird je Fassung nur einmal erzeugt", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  const fassung = fassungVon(repo);
  const pfad = brainCli(repo, "auszug", fassung).stdout.trim();
  // Inhalt ändern, Kopf mit Adapter-Version lassen: gleicher Adapter, also Cache-Hit
  const geaendert = lies(repo, pfad).replace("Am 3. März.", "AM 3. MÄRZ.");
  schreibe(repo, { [pfad]: geaendert });

  brainCli(repo, "auszug", fassung);

  assert.equal(lies(repo, pfad), geaendert);
});

test("Adapter-Version im Cache anders → Auszug wird neu erzeugt (Cache-Miss)", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  const fassung = fassungVon(repo);
  const pfad = brainCli(repo, "auszug", fassung).stdout.trim();
  const cached = lies(repo, pfad);
  // Cache einer fremden Adapter-Version vortäuschen
  const fremd = cached.replace(/adapter=\S+ v\d+/, "adapter=markdown v999");
  assert.notEqual(fremd, cached);
  schreibe(repo, { [pfad]: fremd });

  brainCli(repo, "auszug", fassung);

  assert.equal(lies(repo, pfad), cached);
});

test("Cache einer älteren Adapter-Version → Auszug wird neu erzeugt (wie nach einem Adapter-Update)", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  const fassung = fassungVon(repo);
  const pfad = brainCli(repo, "auszug", fassung).stdout.trim();
  const frisch = lies(repo, pfad);
  // Der Adapter steckt im Werkzeug, seine Version kann der Test nicht selbst erhöhen.
  // Entsprechend veraltet ist ein Cache mit älterer Version im Kopf – der Rückstand nach
  // einem Adapter-Update; auch ihn muss ein Cache-Miss erzwingen.
  const treffer = /adapter=(\S+) v(\d+)/.exec(frisch);
  assert.ok(treffer, frisch);
  const alt = frisch.replace(treffer[0], `adapter=${treffer[1]} v${Number(treffer[2]) - 1}`);
  assert.notEqual(alt, frisch);
  schreibe(repo, { [pfad]: alt });

  brainCli(repo, "auszug", fassung);

  // Neu erzeugt: der Kopf nennt wieder die aktuelle Adapter-Version.
  assert.equal(lies(repo, pfad), frisch);
});

test("Kopf des Auszugs nennt Adapter und dessen Version", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  const fassung = fassungVon(repo);

  const text = lies(repo, brainCli(repo, "auszug", fassung).stdout.trim());

  assert.match(text, /^<!-- Auszug: quelle=workshop fassung=\S+ adapter=markdown v\d+ -->$/m);
});

test("auszug einer Word-Fassung (docx) → Abschnitts-Stellenmarken aus den Überschriften", () => {
  const repo = neuesRepo({
    "raw/protokoll.docx": docx([
      { text: "Entwurf vom 3. März 2026." },
      { text: "Ausgangslage", stil: "Heading1" },
      { text: "Das Altsystem läuft seit 2009 auf Version 4.2." },
      { text: "Schnittstellen", stil: "Heading2" },
      {
        tabelle: [
          ["System", "Protokoll"],
          ["Abrechnung", "SOAP"],
        ],
      },
      { text: "Ziele", stil: "Heading1" },
      { text: "Betrieb vereinfachen." },
    ]),
  });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Abschnitt 0]",
    "[Stelle: Abschnitt 1 – Ausgangslage]",
    "[Stelle: Abschnitt 1.1 – Schnittstellen]",
    "[Stelle: Abschnitt 2 – Ziele]",
  ]);
  // Zahlen und Daten bleiben wörtlich (keine Markdown-Maskierung), Tabellen als GFM-Tabelle
  assert.ok(text.includes("Entwurf vom 3. März 2026."));
  assert.ok(text.includes("Das Altsystem läuft seit 2009 auf Version 4.2."));
  assert.match(text, /\| Abrechnung +\| SOAP +\|/);
  assert.ok(text.indexOf("[Stelle: Abschnitt 2 – Ziele]") < text.indexOf("Betrieb vereinfachen."));
  assert.match(text, /adapter=docx/);
});

test("docx ohne Überschriften-Formatvorlagen → kurze, ganz fette Absätze gelten als Überschriften", () => {
  const repo = neuesRepo({
    "raw/notiz.docx": docx([
      { text: "Zweck", fett: true },
      { text: "Einordnung des Dokuments." },
      { text: "1. Technik", fett: true },
      { text: "Oracle Forms", fett: true },
      { text: "Gehört zum Bestand." },
      { text: "Forms ↔ PL/SQL ↔ Trigger.", fett: true },
      { text: "2. Betrieb", fett: true },
      { text: "Wartung ist aufwendig." },
    ]),
  });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Abschnitt 0 / 0.1 – Zweck]",
    "[Stelle: Abschnitt 1 – Technik]",
    "[Stelle: Abschnitt 1 / 1 – Oracle Forms]",
    "[Stelle: Abschnitt 2 – Betrieb]",
  ]);
  // ein fetter Satz (mit Schlusspunkt) bleibt Text
  assert.ok(text.indexOf("Forms ↔ PL/SQL ↔ Trigger.") > text.indexOf("[Stelle: Abschnitt 1 / 1"));
});

test("docx mit nummerierten Überschriften → Stelle trägt die Nummer aus dem Text", () => {
  const repo = neuesRepo({
    "raw/konzept.docx": docx([
      { text: "Deckblatt." },
      { text: "2 Ausgangslage", stil: "Heading1" },
      { text: "Text A." },
      { text: "2.1. Schnittstellen", stil: "Heading2" },
      { text: "Text B." },
      { text: "5.2 Betrieb", stil: "Heading2" },
      { text: "Text C." },
    ]),
  });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Abschnitt 0]",
    "[Stelle: Abschnitt 2 – Ausgangslage]",
    "[Stelle: Abschnitt 2.1 – Schnittstellen]",
    "[Stelle: Abschnitt 5.2 – Betrieb]",
  ]);
  const einzeln = brainCli(repo, "auszug", fassung, "--stelle", "Abschnitt 2");
  assert.match(einzeln.stdout, /Text B\./);
  assert.doesNotMatch(einzeln.stdout, /Text C\./);
});

test("docx mit teilnummerierten Überschriften → Textnummer, sonst Hauptnummer plus Zählung", () => {
  const repo = neuesRepo({
    "raw/gemischt.docx": docx([
      { text: "Einleitung", stil: "Heading1" },
      { text: "Text 0." },
      { text: "3 Technik", stil: "Heading1" },
      { text: "Text A." },
      { text: "Betrieb", stil: "Heading2" },
      { text: "Text B." },
      { text: "Rufbereitschaft", stil: "Heading3" },
      { text: "Text C." },
      { text: "Wartung", stil: "Heading2" },
      { text: "Text D." },
      { text: "4 Recht", stil: "Heading1" },
      { text: "Text E." },
      { text: "Haftung", stil: "Heading2" },
      { text: "Text F." },
    ]),
  });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Abschnitt 0 / 1 – Einleitung]",
    "[Stelle: Abschnitt 3 – Technik]",
    "[Stelle: Abschnitt 3 / 1 – Betrieb]",
    "[Stelle: Abschnitt 3 / 1.1 – Rufbereitschaft]",
    "[Stelle: Abschnitt 3 / 2 – Wartung]",
    "[Stelle: Abschnitt 4 – Recht]",
    "[Stelle: Abschnitt 4 / 1 – Haftung]",
  ]);
  const betrieb = brainCli(repo, "auszug", fassung, "--stelle", "Abschnitt 3 / 1");
  assert.match(betrieb.stdout, /Text B\./);
  assert.match(betrieb.stdout, /Text C\./);
  assert.doesNotMatch(betrieb.stdout, /Text D\./);
  const technik = brainCli(repo, "auszug", fassung, "--stelle", "Abschnitt 3");
  assert.match(technik.stdout, /Text A\./);
  assert.match(technik.stdout, /Text D\./);
  assert.doesNotMatch(technik.stdout, /Text E\./);
  const mitTitel = brainCli(repo, "auszug", fassung, "--stelle", "Abschnitt 3 / 2 – Wartung");
  assert.match(mitTitel.stdout, /Text D\./);
  assert.doesNotMatch(mitTitel.stdout, /Text B\./);
});

test("docx teilnummeriert mit doppelter Textnummer → Zählung des Adapters bleibt", () => {
  const repo = neuesRepo({
    "raw/doppelt.docx": docx([
      { text: "3 Technik", stil: "Heading1" },
      { text: "Betrieb", stil: "Heading2" },
      { text: "3 Recht", stil: "Heading1" },
    ]),
  });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Abschnitt 1 – 3 Technik]",
    "[Stelle: Abschnitt 1.1 – Betrieb]",
    "[Stelle: Abschnitt 2 – 3 Recht]",
  ]);
});

test("auszug einer Excel-Fassung (xlsx) → eine Stelle je Blatt (Name), Tabelle als GFM-Markdown", () => {
  const repo = neuesRepo({
    "raw/systeme.xlsx": xlsx([
      {
        name: "Systeme",
        zeilen: [
          ["System", "Version", "Betrieb seit"],
          ["Abrechnung", 4.2, 2009],
          ["Portal", { inline: "neu" }, null],
        ],
      },
      {
        name: "Schnittstellen",
        zeilen: [
          ["Von", "Nach"],
          ["Abrechnung", "Portal"],
        ],
      },
    ]),
  });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Blatt Systeme]", "[Stelle: Blatt Schnittstellen]"]);
  const blatt1 = text.slice(text.indexOf("[Stelle: Blatt Systeme]"), text.indexOf("[Stelle: Blatt Schnittstellen]"));
  assert.match(blatt1, /^\| System +\| Version +\| Betrieb seit +\|$/m);
  assert.match(blatt1, /^\| [-:]+ *\| [-:]+ *\| [-:]+ *\|$/m);
  assert.match(blatt1, /^\| Abrechnung +\| 4\.2 +\| 2009 +\|$/m);
  assert.match(blatt1, /^\| Portal +\| neu +\| +\|$/m);
  assert.match(text.slice(text.indexOf("[Stelle: Blatt Schnittstellen]")), /^\| Abrechnung +\| Portal +\|$/m);
  assert.match(text, /adapter=xlsx/);
});

test("xlsx: Datum lesbar, | und Zeilenumbruch in Zellen sprengen die Tabelle nicht, leere Blätter nur als Marke", () => {
  const repo = neuesRepo({
    "raw/plan.xlsx": xlsx([
      {
        name: "Plan",
        zeilen: [
          [null, null, null],
          [null, "Aufgabe", "Fällig"],
          [null, "Abgleich A | B", { datum: 46289 }],
          [null, "Zeile eins\nZeile zwei", null],
        ],
      },
      { name: "Leer", zeilen: [] },
    ]),
  });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.match(text, /^\| Aufgabe +\| Fällig +\|$/m);
  assert.match(text, /^\| Abgleich A \\\| B +\| 24\.09\.2026 +\|$/m);
  assert.match(text, /^\| Zeile eins<br>Zeile zwei +\| +\|$/m);
  assert.match(text, /\[Stelle: Blatt Leer\]\s*$/);
});

test("xlsx: ein Backslash vor | in einer Zelle bleibt wörtlich, das | wird trotzdem maskiert", () => {
  const repo = neuesRepo({
    "raw/plan.xlsx": xlsx([
      {
        name: "Plan",
        zeilen: [
          ["Pfad", "Wert"],
          ["a\\|b", "c"],
        ],
      },
    ]),
  });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 0, r.stderr);
  assert.ok(lies(repo, r.stdout.trim()).includes(String.raw`a\\\|b`));
});

test("xlsx: mehrere Backslashes vor | werden alle verdoppelt; ein Backslash ohne | am Zellenende bleibt unverändert", () => {
  const repo = neuesRepo({
    "raw/plan.xlsx": xlsx([
      {
        name: "Plan",
        zeilen: [
          ["Pfad", "Wert"],
          ["a\\\\|b", "x"],
          ["C:\\", "y"],
        ],
      },
    ]),
  });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.ok(text.includes(`a${"\\".repeat(5)}|b`), "zwei Backslashes → vier, dann \\| (fünf insgesamt)");
  assert.ok(text.includes("| C:\\ | y |"), "Backslash ohne | bleibt wörtlich");
});

test("auszug einer PlantUML-Datei (puml) → Abschnitte wie bei Markdown", () => {
  const repo = neuesRepo({ "raw/diagramm.puml": "@startuml\nBenutzer -> System: Anmeldung\n@enduml\n" });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.match(text, /@startuml/);
  assert.match(text, /Benutzer -> System: Anmeldung/);
  assert.match(text, /\[Stelle: Abschnitt 0\]/);
  assert.match(text, /adapter=markdown/);
});

test("auszug einer beschädigten docx → klarer Befund statt Absturz", () => {
  const repo = neuesRepo({ "raw/kaputt.docx": "kein zip" });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /nicht lesbar/);
  assert.doesNotMatch(r.stderr, /at .*\.ts:\d+/);
});

test("auszug für unbekannten Dateityp → klare Meldung und Exit-Code ungleich 0", () => {
  const repo = neuesRepo({ "raw/skizze.xyz": "binär" });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /Kein Adapter für Dateityp \.xyz/);
});

test("auszug einer leeren Vorlage (nur Überschriften) → Pfad, Hinweis und Exit-Code 4", () => {
  const leer = docx([
    { text: "Protokoll", stil: "Heading1" },
    { text: "Teilnehmende", stil: "Heading2" },
    { text: "" },
    { text: "Ergebnisse", stil: "Heading2" },
  ]);
  const repo = neuesRepo({ "raw/vorlage.docx": leer });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 4);
  assert.match(r.stdout.trim(), /^\.brain\/auszuege\/vorlage\/[0-9a-f]{12}\.md$/);
  assert.match(r.stderr, /enthält keinen Text außer Überschriften/);
});

test("Markdown-Vorlage nur mit Kommentaren und Überschriften → Exit-Code 4", () => {
  const repo = neuesRepo({
    "raw/formular.md":
      "<!-- Vorlage, bitte ausfüllen -->\n\n# Protokoll\n\n## Teilnehmende\n\n<!-- hier eintragen -->\n",
  });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 4, r.stdout);
  assert.match(r.stderr, /enthält keinen Text außer Überschriften/);
});

test("Markdown mit Text nach einem Kopfkommentar → kein Leer-Befund", () => {
  const repo = neuesRepo({
    "raw/notiz.md": "<!-- Stand: 2026 -->\n\n# Notiz\n\nDer Plan steht.\n<!-- Ende -->\n",
  });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 0, r.stderr);
  assert.match(lies(repo, r.stdout.trim()), /Der Plan steht\./);
});

test("auszug für unbekannte Fassung → klare Meldung", () => {
  const repo = neuesRepo();

  const r = brainCli(repo, "auszug", "raw/fassungen/gibt-es-nicht/0.md");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Unbekannte Fassung/);
});

test("auszug --stellen → Stellenliste mit Größe je Stelle (für große Quellen)", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  brainCliJson(repo, "fassungen");

  const liste = brainCliJson<{
    auszug: string;
    zeichen: number;
    stellen: { stelle: string; titel?: string; zeichen: number }[];
  }>(repo, "auszug", "workshop", "--stellen");

  assert.match(liste.auszug, /^\.brain\/auszuege\/workshop\/[0-9a-f]{12}\.md$/);
  assert.deepEqual(
    liste.stellen.map((s) => [s.stelle, s.titel]),
    [
      ["Abschnitt 0", undefined],
      ["Abschnitt 1", "Workshop"],
      ["Abschnitt 1.1", "Ziele"],
      ["Abschnitt 1.2", "Termine"],
    ],
  );
  assert.ok(liste.stellen.every((s) => s.zeichen > 0));
  assert.ok(liste.zeichen >= liste.stellen.reduce((n, s) => n + s.zeichen, 0));
});

test("auszug --stelle <stelle> → nur diese Stelle samt Unterstellen und ihren Marken", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  brainCliJson(repo, "fassungen");

  const r = brainCli(repo, "auszug", "workshop", "--stelle", "Abschnitt 1");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.stdout.match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Abschnitt 1 – Workshop]",
    "[Stelle: Abschnitt 1.1 – Ziele]",
    "[Stelle: Abschnitt 1.2 – Termine]",
  ]);
  assert.match(r.stdout, /Am 3\. März\./);
  assert.doesNotMatch(r.stdout, /Vorbemerkung/);

  const einzeln = brainCli(repo, "auszug", "workshop", "--stelle", "Abschnitt 1.1 – Ziele");
  assert.equal(einzeln.code, 0, einzeln.stderr);
  assert.match(einzeln.stdout, /Ziel A/);
  assert.doesNotMatch(einzeln.stdout, /Termine|Einleitung/);
});

test("auszug --stelle mit unbekannter Stelle → klare Meldung mit Verweis auf --stellen", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  brainCliJson(repo, "fassungen");

  const r = brainCli(repo, "auszug", "workshop", "--stelle", "Abschnitt 9");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Abschnitt 9/);
  assert.match(r.stderr, /--stellen/);
});

test("auszug --stelle --ohne-unterstellen → nur eigener Text der Stelle; ohne Option wie bisher", () => {
  const repo = neuesRepo({ "raw/workshop.md": QUELLE });
  brainCliJson(repo, "fassungen");

  const r = brainCli(repo, "auszug", "workshop", "--stelle", "Abschnitt 1", "--ohne-unterstellen");

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(r.stdout.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Abschnitt 1 – Workshop]"]);
  assert.doesNotMatch(r.stdout, /Ziel A|Am 3\. März/);
  const mit = brainCli(repo, "auszug", "workshop", "--stelle", "Abschnitt 1");
  assert.equal(mit.stdout.match(/^\[Stelle: .*\]$/gm)?.length, 3);
  const unbekannt = brainCli(repo, "auszug", "workshop", "--stelle", "Abschnitt 9", "--ohne-unterstellen");
  assert.equal(unbekannt.code, 2, unbekannt.stderr);
  assert.match(unbekannt.stderr, /Stelle „Abschnitt 9“ fehlt im Auszug/);
  assert.equal(unbekannt.stdout, "");
  const falsch = brainCli(repo, "auszug", "workshop", "--stellen", "--ohne-unterstellen");
  assert.equal(falsch.code, 2, falsch.stderr);
  assert.match(falsch.stderr, /Aufruf/);
});
