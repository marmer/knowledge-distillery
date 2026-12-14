// Portal-Dienst (#399): Handler mit Anfrage-Objekten, ohne Socket. Zugriffsschutz (fremder Origin, falscher Host,
// fehlendes Token), freie Lesezugriffe, Zustandsstrom (SSE), Start, Stopp und alle stoppen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { type Anfrage, type Antwort, erzeugeHandler } from "../src/dienst/handler.ts";
import { type Karte, portalSeite } from "../src/dienst/seite.ts";
import { erzeugeZugriffsschutz, TOKEN_KOPF } from "../src/dienst/zugriffsschutz.ts";
import {
  erzeugeLaufzeit,
  type Anschluss,
  type ProzessHoerer,
  type Prozessstarter,
} from "../src/laufzeit/supervisor.ts";

const PORT = 39000;
const TOKEN = "geheim";
const karten: Karte[] = [
  { name: "alpha", titel: "Alpha <1>", port: 39002 },
  { name: "beta", titel: "Beta", port: 39003 },
  { name: "alt", hinweis: "Format 99 <neu>" },
];

function aufbau() {
  const hoerer = new Map<string, ProzessHoerer>();
  const gestoppt: string[] = [];
  const starter: Prozessstarter = {
    starte(brain, _anschluss: Anschluss, h) {
      hoerer.set(brain.name, h);
      return { beende: () => void gestoppt.push(brain.name) };
    },
  };
  const laufzeit = erzeugeLaufzeit({
    brains: ["alpha", "beta"].map((name) => ({ name, inhalt: `/b/${name}`, konfiguration: "-" })),
    starter,
    waechter: { beobachte: () => () => {} },
  });
  const behandle = erzeugeHandler({ karten, laufzeit, schutz: erzeugeZugriffsschutz(PORT, TOKEN) });
  return { behandle, laufzeit, hoerer, gestoppt };
}

const eigen = { host: `localhost:${PORT}`, origin: `http://localhost:${PORT}`, [TOKEN_KOPF]: TOKEN };
const post = (pfad: string, kopf: Record<string, string | undefined> = eigen): Anfrage => ({
  methode: "POST",
  pfad,
  kopf,
});
const get = (pfad: string, kopf: Record<string, string | undefined> = { host: `localhost:${PORT}` }): Anfrage => ({
  methode: "GET",
  pfad,
  kopf,
});
const text = (a: Antwort): string => ("text" in a ? a.text : "");
const zustand = (laufzeit: ReturnType<typeof aufbau>["laufzeit"], name: string) =>
  laufzeit.momentaufnahme().find((e) => e.name === name)?.zustand;

test("Start und Stopp eines Brains mit eigener Seite, Origin und Token wirken auf die Laufzeit", () => {
  const { behandle, laufzeit, hoerer } = aufbau();

  const start = behandle(post("/api/brains/alpha/start"));
  assert.equal(start.status, 200);
  assert.equal(zustand(laufzeit, "alpha"), "startet");
  hoerer.get("alpha")?.bereit();
  assert.equal(zustand(laufzeit, "alpha"), "laeuft");

  assert.equal(behandle(post("/api/brains/alpha/stop")).status, 200);
  assert.equal(zustand(laufzeit, "alpha"), "gestoppt");
});

test("alle stoppen stoppt jedes Brain", () => {
  const { behandle, laufzeit } = aufbau();
  behandle(post("/api/brains/alpha/start"));
  behandle(post("/api/brains/beta/start"));

  assert.equal(behandle(post("/api/stop-alle")).status, 200);

  assert.equal(zustand(laufzeit, "alpha"), "gestoppt");
  assert.equal(zustand(laufzeit, "beta"), "gestoppt");
});

test("ändernde Aufrufe mit fremdem Origin werden abgewiesen und ändern nichts", () => {
  const { behandle, laufzeit } = aufbau();

  const a = behandle(post("/api/brains/alpha/start", { ...eigen, origin: "http://boese.example" }));

  assert.equal(a.status, 403);
  assert.equal(zustand(laufzeit, "alpha"), "gestoppt");
});

test("ändernde Aufrufe mit falschem Host werden abgewiesen (DNS-Rebinding)", () => {
  const { behandle, laufzeit } = aufbau();

  const a = behandle(post("/api/brains/alpha/start", { ...eigen, host: "boese.example:39000" }));
  const b = behandle(post("/api/brains/alpha/start", { ...eigen, host: "localhost:1234" }));

  assert.equal(a.status, 403);
  assert.equal(b.status, 403);
  assert.equal(zustand(laufzeit, "alpha"), "gestoppt");
});

test("ändernde Aufrufe ohne oder mit falschem Token werden abgewiesen", () => {
  const { behandle, laufzeit } = aufbau();

  const ohne = behandle(post("/api/brains/alpha/start", { host: eigen.host, origin: eigen.origin }));
  const falsch = behandle(post("/api/stop-alle", { ...eigen, [TOKEN_KOPF]: "raten" }));

  assert.equal(ohne.status, 401);
  assert.equal(falsch.status, 401);
  assert.equal(zustand(laufzeit, "alpha"), "gestoppt");
});

test("ein Aufruf ohne Origin (Kommandozeile) mit gültigem Token ist erlaubt", () => {
  const { behandle } = aufbau();

  const a = behandle(post("/api/brains/alpha/start", { host: eigen.host, [TOKEN_KOPF]: TOKEN }));

  assert.equal(a.status, 200);
});

test("ändernde Aufrufe verlangen POST; GET auf Start oder Stopp ändert nie etwas", () => {
  const { behandle, laufzeit } = aufbau();

  assert.equal(behandle(get("/api/brains/alpha/start", eigen)).status, 404);
  assert.equal(behandle({ methode: "DELETE", pfad: "/api/brains/alpha/stop", kopf: eigen }).status, 405);
  assert.equal(zustand(laufzeit, "alpha"), "gestoppt");
});

test("unbekannte Brains und Brains mit Hinweis (ohne Oberfläche) geben 404", () => {
  const { behandle } = aufbau();

  assert.equal(behandle(post("/api/brains/nix/start")).status, 404);
  assert.equal(behandle(post("/api/brains/alt/start")).status, 404);
});

test("lesende Aufrufe sind frei: Zustand und Log brauchen weder Token noch Origin, nur den richtigen Host", () => {
  const { behandle, hoerer } = aufbau();
  behandle(post("/api/brains/alpha/start"));
  hoerer.get("alpha")?.zeile("Quartz baut");

  const z = behandle(get("/api/zustand"));
  const l = behandle(get("/api/log/alpha"));

  assert.equal(z.status, 200);
  assert.deepEqual(
    JSON.parse(text(z)).map((e: { name: string; zustand: string }) => [e.name, e.zustand]),
    [
      ["alpha", "startet"],
      ["beta", "gestoppt"],
    ],
  );
  assert.deepEqual(JSON.parse(text(l)), { name: "alpha", zeilen: ["Quartz baut"] });
  assert.equal(behandle(get("/api/log/nix")).status, 404);
});

test("die Seite trägt das Token und listet Brains mit Zustand und Knöpfen; fremde Hosts bekommen sie nicht", () => {
  const { behandle } = aufbau();

  const seite = behandle(get("/"));
  const fremd = behandle(get("/", { host: "boese.example" }));

  assert.equal(seite.status, 200);
  assert.match(text(seite), new RegExp(`<meta name="brain-token" content="${TOKEN}">`));
  assert.match(text(seite), /data-name="alpha"[^>]*data-zustand="gestoppt"/);
  assert.match(text(seite), /Alpha &lt;1&gt;/);
  assert.match(text(seite), /Format 99 &lt;neu&gt;/);
  assert.equal(fremd.status, 403);
  assert.doesNotMatch(text(fremd), new RegExp(TOKEN));
});

test("die Seite verweist ohne Brain auf anlegen und einrichten", () => {
  const html = portalSeite([{ name: "leitstand-sued", titel: "Beispiel", port: 39001 }], [], "t");

  assert.match(html, /noch kein Brain/i);
  assert.match(html, /\.\/brain anlegen/);
});

test("der Zustandsstrom schickt erst die Momentaufnahme, dann jeden Wechsel, und meldet sich bei Verbindungsende ab", () => {
  const { behandle, hoerer } = aufbau();
  const antwort = behandle(get("/api/ereignisse"));
  assert.ok("strom" in antwort);
  assert.equal(antwort.kopf["content-type"], "text/event-stream");
  const gesendet: string[] = [];

  const ab = antwort.strom((t) => gesendet.push(t));
  behandle(post("/api/brains/alpha/start"));
  hoerer.get("alpha")?.bereit();
  ab();
  behandle(post("/api/brains/beta/start"));

  const daten = gesendet.map((s) => JSON.parse(s.replace(/^data: /, "")));
  assert.equal(daten.length, 3);
  assert.deepEqual(
    daten[0].map((e: { zustand: string }) => e.zustand),
    ["gestoppt", "gestoppt"],
  );
  assert.deepEqual([daten[1].name, daten[1].zustand], ["alpha", "startet"]);
  assert.deepEqual([daten[2].name, daten[2].zustand], ["alpha", "laeuft"]);
});

test("der Zustand nennt die Ursache eines Absturzes", () => {
  const { behandle, hoerer } = aufbau();
  behandle(post("/api/brains/alpha/start"));

  hoerer.get("alpha")?.beendet("Prozess beendet mit Code 1");

  const z = JSON.parse(text(behandle(get("/api/zustand"))));
  assert.equal(z[0].zustand, "abgestuerzt");
  assert.equal(z[0].ursache, "Prozess beendet mit Code 1");
});

test("auch lesende Aufrufe mit falschem oder fehlendem Host werden abgewiesen, der Zustandsstrom eingeschlossen (DNS-Rebinding)", () => {
  const { behandle } = aufbau();

  for (const pfad of ["/api/zustand", "/api/log/alpha", "/api/ereignisse", "/"]) {
    assert.equal(behandle(get(pfad, { host: "boese.example:39000" })).status, 403, pfad);
    assert.equal(behandle(get(pfad, {})).status, 403, pfad);
  }
  assert.equal(behandle({ methode: "HEAD", pfad: "/api/zustand", kopf: { host: "x:1" } }).status, 403);
});

test("fehlerhaft kodierte Brain-Namen im Pfad geben 400 statt eines Fehlers", () => {
  const { behandle } = aufbau();

  assert.equal(behandle(get("/api/log/%E0%A4%A")).status, 400);
  assert.equal(behandle(post("/api/brains/%E0%A4%A/start")).status, 400);
});

test("Neustart-Knopf: ein abgestürztes Brain startet über POST mit Token neu, ohne Token nicht", () => {
  const { behandle, laufzeit, hoerer } = aufbau();
  behandle(post("/api/brains/alpha/start"));
  hoerer.get("alpha")?.zeile("Failed to process markdown `content/x.md`: Invalid frontmatter: kaputt");
  hoerer.get("alpha")?.beendet("Prozess beendet mit Code 1");
  assert.equal(zustand(laufzeit, "alpha"), "abgestuerzt");
  const zeigt = text(behandle(get("/api/zustand")));
  assert.match(zeigt, /Front-Matter ungültig in Datei content\/x\.md/);

  assert.equal(behandle(post("/api/brains/alpha/start", { host: eigen.host, origin: eigen.origin })).status, 401);
  assert.equal(zustand(laufzeit, "alpha"), "abgestuerzt");
  assert.equal(behandle(post("/api/brains/alpha/start")).status, 200);
  assert.equal(zustand(laufzeit, "alpha"), "startet");
});
