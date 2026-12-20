// Brain-Laufzeit (Supervisor, #399): getestet am Interface mit Fake-Prozessstarter, Fake-Dateiwächter und Fake-Uhr.
// Die Zustandsmaschine dahinter hat keine eigenen Tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  type Anschluss,
  type BrainSpec,
  type Dateiwaechter,
  erzeugeLaufzeit,
  type LaufzeitEreignis,
  type ProzessHoerer,
  type Prozessstarter,
  type Uhr,
} from "../src/laufzeit/supervisor.ts";
import { ursacheAusLog } from "../src/laufzeit/ursache.ts";

type Lauf = { brain: BrainSpec; anschluss: Anschluss; hoerer: ProzessHoerer; beendet: boolean };

function fakeStarter(): Prozessstarter & { laeufe: Lauf[]; wirft?: string } {
  const laeufe: Lauf[] = [];
  const starter = {
    laeufe,
    wirft: undefined as string | undefined,
    starte(brain: BrainSpec, anschluss: Anschluss, hoerer: ProzessHoerer) {
      if (starter.wirft) throw new Error(starter.wirft);
      const lauf: Lauf = { brain, anschluss, hoerer, beendet: false };
      laeufe.push(lauf);
      return {
        beende: () => {
          lauf.beendet = true;
        },
      };
    },
  };
  return starter;
}

function fakeWaechter(): Dateiwaechter & { aktiv: Map<string, (pfad: string) => void> } {
  const aktiv = new Map<string, (pfad: string) => void>();
  return {
    aktiv,
    beobachte(ordner, bei) {
      aktiv.set(ordner, bei);
      return () => void aktiv.delete(ordner);
    },
  };
}

function fakeUhr(): Uhr & { vor(ms: number): void } {
  let jetzt = 1000;
  let fristen: { bei: number; fn: () => void }[] = [];
  return {
    jetzt: () => jetzt,
    nach(ms, fn) {
      const frist = { bei: jetzt + ms, fn };
      fristen.push(frist);
      return () => {
        fristen = fristen.filter((f) => f !== frist);
      };
    },
    vor(ms) {
      jetzt += ms;
      for (const f of fristen.filter((x) => x.bei <= jetzt)) {
        fristen = fristen.filter((x) => x !== f);
        f.fn();
      }
    },
  };
}

const alpha: BrainSpec = { name: "alpha", inhalt: "/b/alpha/content", konfiguration: "/k/alpha.yaml" };
const beta: BrainSpec = { name: "beta", inhalt: "/b/beta/content", konfiguration: "/k/beta.yaml" };

function aufbau() {
  const starter = fakeStarter();
  const waechter = fakeWaechter();
  const uhr = fakeUhr();
  const laufzeit = erzeugeLaufzeit({
    brains: [alpha, beta],
    starter,
    waechter,
    uhr,
    startFristMs: 60_000,
    logZeilen: 3,
  });
  const zustand = (name: string) => laufzeit.momentaufnahme().find((e) => e.name === name)?.zustand;
  return { starter, waechter, uhr, laufzeit, zustand };
}

test("alle Brains sind anfangs gestoppt", () => {
  const { laufzeit } = aufbau();

  assert.deepEqual(
    laufzeit.momentaufnahme().map((e) => [e.name, e.zustand]),
    [
      ["alpha", "gestoppt"],
      ["beta", "gestoppt"],
    ],
  );
});

test("Start führt über startet zu läuft, sobald der Prozess bereit meldet; der Anschluss steht in der Momentaufnahme", () => {
  const { laufzeit, starter, zustand } = aufbau();

  laufzeit.starte("alpha");
  assert.equal(zustand("alpha"), "startet");
  assert.equal(zustand("beta"), "gestoppt");
  assert.equal(starter.laeufe[0]?.brain.name, "alpha");

  starter.laeufe[0]?.hoerer.bereit();
  assert.equal(zustand("alpha"), "laeuft");
  assert.deepEqual(laufzeit.momentaufnahme()[0]?.anschluss, starter.laeufe[0]?.anschluss);
});

test("Start ist idempotent: ein zweiter Start startet keinen zweiten Prozess", () => {
  const { laufzeit, starter } = aufbau();

  laufzeit.starte("alpha");
  laufzeit.starte("alpha");
  starter.laeufe[0]?.hoerer.bereit();
  laufzeit.starte("alpha");

  assert.equal(starter.laeufe.length, 1);
});

test("Stopp beendet den Prozess und ist idempotent", () => {
  const { laufzeit, starter, zustand } = aufbau();
  laufzeit.starte("alpha");
  starter.laeufe[0]?.hoerer.bereit();

  laufzeit.stoppe("alpha");
  laufzeit.stoppe("alpha");
  laufzeit.stoppe("beta");

  assert.equal(starter.laeufe[0]?.beendet, true);
  assert.equal(zustand("alpha"), "gestoppt");
  assert.equal(laufzeit.momentaufnahme()[0]?.anschluss, undefined);
});

test("Abbruch beim Start: Stopp mitten im Start macht aus startet gestoppt, spätere Meldungen des Prozesses ändern nichts", () => {
  const { laufzeit, starter, zustand } = aufbau();
  laufzeit.starte("alpha");

  laufzeit.stoppe("alpha");
  starter.laeufe[0]?.hoerer.bereit();
  starter.laeufe[0]?.hoerer.beendet("Prozess beendet durch Signal SIGTERM");

  assert.equal(starter.laeufe[0]?.beendet, true);
  assert.equal(zustand("alpha"), "gestoppt");
  assert.equal(laufzeit.momentaufnahme()[0]?.ursache, undefined);
});

test("nach einem Stopp startet ein neuer Start einen frischen Prozess mit neuem Anschluss", () => {
  const { laufzeit, starter, zustand } = aufbau();
  laufzeit.starte("alpha");
  laufzeit.stoppe("alpha");

  laufzeit.starte("alpha");
  starter.laeufe[0]?.hoerer.bereit(); // Nachzügler des alten Laufs

  assert.equal(starter.laeufe.length, 2);
  assert.equal(zustand("alpha"), "startet");
  assert.notEqual(starter.laeufe[1]?.anschluss.port, starter.laeufe[0]?.anschluss.port);
});

test("alle stoppen beendet jeden laufenden Prozess", () => {
  const { laufzeit, starter, zustand } = aufbau();
  laufzeit.starte("alpha");
  laufzeit.starte("beta");
  starter.laeufe[0]?.hoerer.bereit();

  laufzeit.stoppeAlle();

  assert.deepEqual(
    starter.laeufe.map((l) => l.beendet),
    [true, true],
  );
  assert.equal(zustand("alpha"), "gestoppt");
  assert.equal(zustand("beta"), "gestoppt");
});

test("endet der Prozess von selbst, ist das Brain abgestürzt und nennt die Ursache; ein neuer Start ist möglich", () => {
  const { laufzeit, starter, zustand } = aufbau();
  laufzeit.starte("alpha");
  starter.laeufe[0]?.hoerer.bereit();

  starter.laeufe[0]?.hoerer.beendet("Prozess beendet mit Code 1");

  assert.equal(zustand("alpha"), "abgestuerzt");
  assert.equal(laufzeit.momentaufnahme()[0]?.ursache, "Prozess beendet mit Code 1");
  laufzeit.starte("alpha");
  assert.equal(zustand("alpha"), "startet");
  assert.equal(laufzeit.momentaufnahme()[0]?.ursache, undefined);
});

test("wird ein Start nicht rechtzeitig bereit, gilt er als abgestürzt und der Prozess wird beendet", () => {
  const { laufzeit, starter, uhr, zustand } = aufbau();
  laufzeit.starte("alpha");

  uhr.vor(59_000);
  assert.equal(zustand("alpha"), "startet");
  uhr.vor(2_000);

  assert.equal(zustand("alpha"), "abgestuerzt");
  assert.match(laufzeit.momentaufnahme()[0]?.ursache ?? "", /nicht rechtzeitig/);
  assert.equal(starter.laeufe[0]?.beendet, true);
});

test("ein bereiter Start verfällt nicht an der Frist", () => {
  const { laufzeit, starter, uhr, zustand } = aufbau();
  laufzeit.starte("alpha");
  starter.laeufe[0]?.hoerer.bereit();

  uhr.vor(120_000);

  assert.equal(zustand("alpha"), "laeuft");
});

test("ohne startFristMs-Option gilt der Default von 120 s: bei 119_999 ms noch startet, bei 120_000 ms abgestürzt", () => {
  const starter = fakeStarter();
  const uhr = fakeUhr();
  const laufzeit = erzeugeLaufzeit({ brains: [alpha], starter, waechter: fakeWaechter(), uhr });
  const zustand = () => laufzeit.momentaufnahme()[0]?.zustand;

  laufzeit.starte("alpha");
  uhr.vor(119_999);
  assert.equal(zustand(), "startet");
  uhr.vor(1);

  assert.equal(zustand(), "abgestuerzt");
  assert.match(laufzeit.momentaufnahme()[0]?.ursache ?? "", /nicht rechtzeitig/);
  assert.equal(starter.laeufe[0]?.beendet, true);
});

test("pro Brain gilt die Frist aus dem BrainSpec statt des Defaults: alpha mit 300 s bleibt bei 150 s startet, beta ohne Angabe kippt bei 120 s", () => {
  const gross: BrainSpec = { ...alpha, startFristMs: 300_000 };
  const starter = fakeStarter();
  const uhr = fakeUhr();
  const laufzeit = erzeugeLaufzeit({ brains: [gross, beta], starter, waechter: fakeWaechter(), uhr });
  const zustand = (name: string) => laufzeit.momentaufnahme().find((e) => e.name === name)?.zustand;

  laufzeit.starte("alpha");
  laufzeit.starte("beta");
  uhr.vor(150_000);

  assert.equal(zustand("alpha"), "startet", "BrainSpec.startFristMs hebt die Frist an");
  assert.equal(zustand("beta"), "abgestuerzt", "ohne Angabe gilt der Default von 120 s");
  uhr.vor(150_000);

  assert.equal(zustand("alpha"), "abgestuerzt");
});

test("ein Starter, der beim Start wirft, macht das Brain zu abgestürzt mit der Ursache", async () => {
  const { laufzeit, starter, zustand } = aufbau();
  starter.wirft = "Arbeitskopie nicht anlegbar";

  laufzeit.starte("alpha");
  await Promise.resolve();

  assert.equal(zustand("alpha"), "abgestuerzt");
  assert.match(laufzeit.momentaufnahme()[0]?.ursache ?? "", /Arbeitskopie nicht anlegbar/);
});

test("das Log sammelt die Zeilen des Laufs (nur die letzten) und beginnt mit jedem Start neu", () => {
  const { laufzeit, starter } = aufbau();
  laufzeit.starte("alpha");
  for (const z of ["eins", "zwei", "drei", "vier"]) starter.laeufe[0]?.hoerer.zeile(z);

  assert.deepEqual(laufzeit.log("alpha"), ["zwei", "drei", "vier"]);
  assert.deepEqual(laufzeit.log("beta"), []);

  laufzeit.stoppe("alpha");
  laufzeit.starte("alpha");
  assert.deepEqual(laufzeit.log("alpha"), []);
});

test("das Log bleibt nach einem Absturz lesbar", () => {
  const { laufzeit, starter } = aufbau();
  laufzeit.starte("alpha");
  starter.laeufe[0]?.hoerer.zeile("Fehler in seite.md");
  starter.laeufe[0]?.hoerer.beendet("Prozess beendet mit Code 1");

  assert.deepEqual(laufzeit.log("alpha"), ["Fehler in seite.md"]);
});

test("Beobachter sehen jeden Zustandswechsel und können sich abmelden", () => {
  const { laufzeit, starter } = aufbau();
  const gesehen: string[] = [];
  const ab = laufzeit.beobachte((e) => {
    if (e.art === "zustand") gesehen.push(`${e.eintrag.name}:${e.eintrag.zustand}`);
  });

  laufzeit.starte("alpha");
  starter.laeufe[0]?.hoerer.bereit();
  laufzeit.stoppe("alpha");
  ab();
  laufzeit.starte("beta");

  assert.deepEqual(gesehen, ["alpha:startet", "alpha:laeuft", "alpha:gestoppt"]);
});

test("Dateiänderungen im Inhalt eines gestarteten Brains erreichen die Beobachter als Hinweis; gestoppt ist es still", () => {
  const { laufzeit, waechter } = aufbau();
  const hinweise: LaufzeitEreignis[] = [];
  laufzeit.beobachte((e) => {
    if (e.art === "datei") hinweise.push(e);
  });
  assert.equal(waechter.aktiv.size, 0, "gestoppte Brains werden nicht beobachtet");

  laufzeit.starte("alpha");
  waechter.aktiv.get("/b/alpha/content")?.("/b/alpha/content/seite.md");
  laufzeit.stoppe("alpha");

  assert.deepEqual(hinweise, [{ art: "datei", name: "alpha", pfad: "/b/alpha/content/seite.md" }]);
  assert.equal(waechter.aktiv.size, 0, "mit dem Stopp endet die Beobachtung");
});

test("ein abgestürztes Brain bleibt beobachtet", () => {
  const { laufzeit, starter, waechter } = aufbau();
  laufzeit.starte("alpha");
  starter.laeufe[0]?.hoerer.beendet("Prozess beendet mit Code 1");

  assert.ok(waechter.aktiv.has("/b/alpha/content"));
});

// Absturzverhalten (#402). Die Zeile ist die, die Quartz 5.4 bei ungültigem Front-Matter ausgibt.
const QUARTZ_FEHLER = [
  " ERROR ",
  "Failed to process markdown `content/kaputt.md`: Invalid frontmatter: deficient indentation (3:1)",
  " This is a problem in the file's content: fix it and build again.",
];

function stuerzeAb(f: ReturnType<typeof aufbau>, lauf: number, zeilen = QUARTZ_FEHLER) {
  for (const z of zeilen) f.starter.laeufe[lauf]?.hoerer.zeile(z);
  f.starter.laeufe[lauf]?.hoerer.beendet("Prozess beendet mit Code 1");
}
const geaendert = (f: ReturnType<typeof aufbau>, pfad = "/b/alpha/content/kaputt.md") =>
  f.waechter.aktiv.get("/b/alpha/content")?.(pfad);

test("Absturz durch ungültiges Front-Matter nennt Datei und Grund aus dem Log und behält die Logzeilen", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");

  stuerzeAb(f, 0);

  assert.equal(f.zustand("alpha"), "abgestuerzt");
  assert.equal(
    f.laufzeit.momentaufnahme()[0]?.ursache,
    "Front-Matter ungültig in Datei content/kaputt.md: deficient indentation (3:1)",
  );
  assert.equal(f.laufzeit.log("alpha").length, 3);
});

test("ohne erkennbare Ursache im Log bleibt der allgemeine Grund", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");

  stuerzeAb(f, 0, ["irgendwas"]);

  assert.equal(f.laufzeit.momentaufnahme()[0]?.ursache, "Prozess beendet mit Code 1");
});

test("eine Dateiänderung startet das abgestürzte Brain neu, kurz entprellt und nur einmal", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");
  stuerzeAb(f, 0);

  geaendert(f);
  geaendert(f, "/b/alpha/content/zweite.md");
  assert.equal(f.zustand("alpha"), "abgestuerzt", "sofort passiert nichts");
  f.uhr.vor(600);

  assert.equal(f.zustand("alpha"), "startet");
  assert.equal(f.starter.laeufe.length, 2);
  f.starter.laeufe[1]?.hoerer.bereit();
  assert.equal(f.zustand("alpha"), "laeuft");
});

test("ohne Dateiänderung startet ein abgestürztes Brain nie von selbst neu", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");
  stuerzeAb(f, 0);

  f.uhr.vor(24 * 3600_000);

  assert.equal(f.zustand("alpha"), "abgestuerzt");
  assert.equal(f.starter.laeufe.length, 1);
});

test("der Neustart-Knopf (starte) wirkt sofort, ohne Wartezeit", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");
  stuerzeAb(f, 0);
  geaendert(f);
  f.laufzeit.starte("alpha");

  assert.equal(f.zustand("alpha"), "startet");
  f.uhr.vor(5000);
  assert.equal(f.starter.laeufe.length, 2, "der geplante Neustart entfällt");
});

test("Stopp im Absturz verwirft den geplanten Neustart", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");
  stuerzeAb(f, 0);
  geaendert(f);
  f.laufzeit.stoppe("alpha");

  f.uhr.vor(5000);

  assert.equal(f.zustand("alpha"), "gestoppt");
  assert.equal(f.starter.laeufe.length, 1);
});

test("wiederholte Fehlstarts: der Backoff verdoppelt die Wartezeit bis zum Höchstwert, nie eine Endlosschleife", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");
  stuerzeAb(f, 0);
  const wartezeiten: number[] = [];
  for (let lauf = 1; lauf <= 8; lauf++) {
    geaendert(f);
    let gewartet = 0;
    while (f.zustand("alpha") === "abgestuerzt" && gewartet < 200_000) {
      f.uhr.vor(100);
      gewartet += 100;
    }
    wartezeiten.push(gewartet);
    stuerzeAb(f, lauf);
  }

  // Entprellung 500 ms, Basis 2 s, Höchstwert 60 s (Standardwerte); die Serie beginnt mit dem ersten Absturz.
  assert.deepEqual(wartezeiten, [500, 2000, 4000, 8000, 16000, 32000, 60000, 60000]);
  f.uhr.vor(24 * 3600_000);
  assert.equal(f.starter.laeufe.length, 9, "ohne Dateiänderung kein weiterer Start");
});

test("ein stabiler Lauf beendet die Serie: der nächste Absturz startet wieder ohne Backoff", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");
  stuerzeAb(f, 0);
  for (let lauf = 1; lauf <= 3; lauf++) {
    geaendert(f);
    f.uhr.vor(60_000);
    stuerzeAb(f, lauf);
  }
  geaendert(f);
  f.uhr.vor(60_000);
  f.starter.laeufe[4]?.hoerer.bereit();
  f.uhr.vor(31_000);
  stuerzeAb(f, 4);

  geaendert(f);
  f.uhr.vor(600);

  assert.equal(f.zustand("alpha"), "startet");
});

test("kam die Korrektur schon während des Starts, folgt dem Absturz der Neustart ohne weitere Änderung", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");
  geaendert(f);

  stuerzeAb(f, 0);
  f.uhr.vor(600);

  assert.equal(f.zustand("alpha"), "startet");
  assert.equal(f.starter.laeufe.length, 2);
});

test("Dateiänderungen bei laufendem Brain starten nichts neu", () => {
  const f = aufbau();
  f.laufzeit.starte("alpha");
  f.starter.laeufe[0]?.hoerer.bereit();

  geaendert(f);
  f.uhr.vor(5000);

  assert.equal(f.starter.laeufe.length, 1);
  assert.equal(f.zustand("alpha"), "laeuft");
});

test("unbekannte Brains werden abgewiesen", () => {
  const { laufzeit } = aufbau();

  assert.throws(() => laufzeit.starte("nix"), /Unbekanntes Brain/);
  assert.throws(() => laufzeit.log("nix"), /Unbekanntes Brain/);
});

test("ursache sollte bei Front-Matter-Fehler mit Wagenrücklauf und Leerraum vor dem Fehlertext die Datei und den Grund nennen", () => {
  const ursache = ursacheAusLog(["Failed to process html `a.html`:\r  Invalid frontmatter: kaputt"]);

  assert.equal(ursache, "Front-Matter ungültig in Datei a.html: kaputt");
});

test("ursache sollte bei langem Leerraum vor dem Fehlertext denselben Grund liefern", () => {
  const ursache = ursacheAusLog([
    `Failed to process markdown \`x.md\`:${" ".repeat(2000)}Invalid frontmatter: Zeile 3`,
  ]);

  assert.equal(ursache, "Front-Matter ungültig in Datei x.md: Zeile 3");
});

test("ursache sollte bei einem Zeilenende-Zeichen mitten im Fehlertext keine Verarbeitungsmeldung liefern", () => {
  const ursache = ursacheAusLog(["Failed to process markdown `x.md`: Fehler\rmitte"]);

  assert.equal(ursache, undefined);
});

test("ursache sollte bei einer Verarbeitungsmeldung mit und ohne Grund die Datei nennen", () => {
  assert.equal(
    ursacheAusLog(["Failed to process markdown `x.md`: Kaputt irgendwas"]),
    "Verarbeitung fehlgeschlagen in Datei x.md: Kaputt irgendwas",
  );
  assert.equal(ursacheAusLog(["Failed to process html `y.html`:"]), "Verarbeitung fehlgeschlagen in Datei y.html");
});
