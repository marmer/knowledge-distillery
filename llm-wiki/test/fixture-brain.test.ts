// Fixture-Brain Format 2 (#366, #373): Jeder eingebaute Problemfall hat einen Test über ./brain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixtureBrain } from "./fixture-brain.ts";
import { gibtEs, lies, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Befund = { regel: string; datei: string; meldung: string };
type Eintrag = { quelle: string; pfad: string; status: string; wie?: string };

const FASSUNG = {
  alt: "raw/fassungen/betriebshandbuch/008242db53e1.md",
  planung: "raw/fassungen/planung/ea1ad89ac5d3.xlsx",
  scan: "raw/fassungen/scan-formular/5f629fc66d11.pdf",
  alpha: "raw/fassungen/workshop-alpha/ef51bcd489ee.md",
  beta: "raw/fassungen/dokument-beta/f03fee6dd39a.docx",
};

test("das Fixture ist ein lesbares Brain im Format 2 und je Aufruf eine eigene Kopie", () => {
  const a = fixtureBrain();
  const b = fixtureBrain();
  schreibe(a, { "content/ziel.md": "verändert\n" });

  assert.notEqual(lies(b, "content/ziel.md"), "verändert\n");
  assert.deepEqual(JSON.parse(lies(a, "brain-konfig.json")), { format: 2, "engine-quelle": "" });
  assert.equal(brainCli(a, "pruefen").stderr, "");
});

test("pruefen über den CLI → genau der eingebaute Befund: Aussage ohne Beleg und ohne Marke", () => {
  const brain = fixtureBrain();

  const r = brainCli(brain, "pruefen");

  assert.equal(r.code, 1, r.stderr);
  const befunde = JSON.parse(r.stdout) as Befund[];
  assert.deepEqual(
    befunde.map((b) => [b.regel, b.datei]),
    [["beleg-fehlt", "content/prozesse/stoerungsmeldung.md"]],
  );
  assert.match(befunde[0].meldung, /vier Stunden/);
});

test("Widerspruch zwischen Quellen: eine Marke W-1 auf zwei Seiten, Prüfkorb ist aktuell", () => {
  const brain = fixtureBrain();

  const korb = lies(brain, "content/pruefkorb.md");

  assert.match(korb, /W-1 – Anzahl der Nachbarsysteme/);
  assert.match(korb, /komponenten\/leitstand-sued\.md/);
  assert.match(korb, /quellen\/dokument-beta\.md/);
  assert.ok(!(JSON.parse(brainCli(brain, "pruefen").stdout) as Befund[]).some((b) => b.regel === "pruefkorb-aktuell"));
});

test("unbelegte, aber markierte Aussage: Marke U-1 im Prüfkorb", () => {
  const brain = fixtureBrain();

  assert.match(lies(brain, "content/pruefkorb.md"), /U-1 – Ablösetermin/);
  assert.match(lies(brain, "content/prozesse/uebergabe-am-morgen.md"), /\[!unbelegt\] U-1/);
});

test("geänderte Fassung derselben Quelle: vergleich zeigt geänderte Stellen und betroffene Seiten", () => {
  const brain = fixtureBrain();

  const v = brainCliJson<{
    stellen: { stelle: string; status: string }[];
    seiten: { seite: string; betroffen: boolean }[];
  }>(brain, "vergleich", "betriebshandbuch");

  assert.deepEqual(
    v.stellen.map((s) => [s.stelle, s.status]),
    [
      ["Abschnitt 1.1 – 1 Bereitschaft", "geändert"],
      ["Abschnitt 1.3 – 3 Eskalation", "hinzugefügt"],
      ["Abschnitt 1.3 – 3 Sicherung", "entfernt"],
    ],
  );
  assert.deepEqual(
    v.seiten.filter((s) => s.betroffen).map((s) => s.seite),
    [
      "content/personen/bereitschaftsdienst.md",
      "content/prozesse/uebergabe-am-morgen.md",
      "content/quellen/betriebshandbuch.md",
    ],
  );
  assert.ok(gibtEs(brain, FASSUNG.alt), "die ältere Fassung bleibt erhalten");
});

test("Dublette: Kopie unter anderem Namen ist doppelt, die erfassten Quellen sind unverändert", () => {
  const brain = fixtureBrain();

  const liste = brainCliJson<Eintrag[]>(brain, "fassungen");

  const kopie = liste.find((e) => e.pfad === "raw/kopie-workshop-alpha.md");
  assert.equal(kopie?.status, "doppelt");
  assert.equal(kopie?.wie, "workshop-alpha");
  const status = (pfad: string) => liste.find((e) => e.pfad === pfad)?.status;
  for (const pfad of [
    "raw/betriebshandbuch.md",
    "raw/dokument-beta.docx",
    "raw/planung.xlsx",
    "raw/scan-formular.pdf",
    "raw/workshop-alpha.md",
  ]) {
    assert.equal(status(pfad), "unverändert", pfad);
  }
});

test("großes Tabellenblatt: auszug teilt es in Zeilenbereiche", () => {
  const brain = fixtureBrain();

  const r = brainCli(brain, "auszug", FASSUNG.planung);

  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(lies(brain, r.stdout.trim()).match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Blatt Kataster, Zeilen 1–50]",
    "[Stelle: Blatt Kataster, Zeilen 51–100]",
    "[Stelle: Blatt Kataster, Zeilen 101–121]",
  ]);
});

test("gescanntes PDF: auszug meldet Exit 4, hinweise nennt es als bildlastig ohne Transkription", () => {
  const brain = fixtureBrain();

  assert.equal(brainCli(brain, "auszug", FASSUNG.scan).code, 4);
  const hinweise = brainCliJson<Befund[]>(brain, "hinweise");
  assert.deepEqual(
    hinweise.filter((h) => h.regel === "bildlastig").map((h) => h.datei),
    [FASSUNG.scan],
  );
});

test("Umlaute und Sonderzeichen bleiben im Auszug erhalten und sind auffindbar", () => {
  const brain = fixtureBrain();

  const auszug = lies(brain, brainCli(brain, "auszug", FASSUNG.alpha).stdout.trim());
  const treffer = brainCliJson<{ treffer: { datei: string }[] }>(brain, "suche", "muller", "sohne");

  assert.match(auszug, /„Leitstand Süd“/);
  assert.match(auszug, /Müller & Söhne GmbH/);
  assert.match(auszug, /99,5 %/);
  assert.ok(treffer.treffer.some((t) => t.datei === "content/komponenten/leitstand-sued.md"));
  assert.match(lies(brain, brainCli(brain, "auszug", FASSUNG.beta).stdout.trim()), /Zählerfernauslesung/);
});

test("verwaiste Seite: hinweise nennt genau archiv-nord", () => {
  const brain = fixtureBrain();

  const hinweise = brainCliJson<Befund[]>(brain, "hinweise");

  assert.deepEqual(
    hinweise.filter((h) => h.regel === "verwaist").map((h) => h.datei),
    ["content/komponenten/archiv-nord.md"],
  );
});

test("veralteter Ziel-Stand: hinweise nennt genau die Quellenseite mit Stand 2", () => {
  const brain = fixtureBrain();

  const hinweise = brainCliJson<Befund[]>(brain, "hinweise");

  assert.deepEqual(
    hinweise.filter((h) => h.regel === "ziel-stand-veraltet").map((h) => h.datei),
    ["content/quellen/dokument-beta.md"],
  );
});
