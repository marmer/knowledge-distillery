// Brain-Proxy (#401) am Interface mit lokalem Dummy-Quartz (HTTP und WebSocket): Durchreichen von HTTP und WebSocket,
// Umschreiben des Live-Reload-Skripts, HEAD, Wartebild, Fehlerseite mit Ursache, Start nur durch echten Seitenaufruf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import { erzeugeBrainProxy } from "../src/dienst/proxy.ts";
import type { Laufzeit, LaufzeitEreignis, Oberflaechenzustand, ZustandsEintrag } from "../src/laufzeit/supervisor.ts";

const SEITE = {
  accept: "text/html,application/xhtml+xml",
  "sec-fetch-dest": "document",
  "sec-fetch-mode": "navigate",
  "sec-fetch-site": "none",
};
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

const lauschen = (server: Server): Promise<number> =>
  new Promise((ok) => server.listen(0, "127.0.0.1", () => ok((server.address() as AddressInfo).port)));

/** Dummy-Quartz: HTTP-Instanz plus WebSocket-Instanz (Handshake von Hand, sendet "rebuild" nach dem Upgrade). */
async function dummyQuartz() {
  const gesehen: { methode?: string; url?: string; kopf: Record<string, unknown> }[] = [];
  const http = createServer((req, res) => {
    gesehen.push({ methode: req.method, url: req.url, kopf: req.headers });
    if (req.url?.startsWith("/static/resource-after-abc.js")) {
      const body = gzipfrei(`const s = new WebSocket(\`\${wsProtocol}//localhost:${wsPort}\`)`);
      res.writeHead(200, { "content-type": "text/javascript", "content-length": String(Buffer.byteLength(body)) });
      return void res.end(req.method === "HEAD" ? undefined : body);
    }
    if (req.url === "/echo" && req.method === "POST") {
      const teile: Buffer[] = [];
      req.on("data", (t: Buffer) => teile.push(t));
      return void req.on("end", () => {
        res.writeHead(201, { "x-dummy": "ja" });
        res.end(Buffer.concat(teile));
      });
    }
    res.writeHead(200, { "content-type": "text/html", "x-dummy": "ja" });
    res.end(`<h1>Seite ${req.url}</h1>`);
  });
  const ws = createServer();
  const wsSockets = new Set<Duplex>();
  ws.on("upgrade", (req, socket) => {
    wsSockets.add(socket);
    const antwort = createHash("sha1")
      .update(String(req.headers["sec-websocket-key"]) + WS_GUID)
      .digest("base64");
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${antwort}\r\n\r\n`,
    );
    socket.write(Buffer.from([0x81, 7, ...Buffer.from("rebuild")]));
  });
  const port = await lauschen(http);
  const wsPort = await lauschen(ws);
  return {
    port,
    wsPort,
    gesehen,
    schliesse: () => {
      http.closeAllConnections();
      http.close();
      for (const s of wsSockets) s.destroy();
      ws.close();
    },
  };
}
const gzipfrei = (s: string) => s;

/** Laufzeit-Stub: ein Brain mit steuerbarem Zustand; zählt Starts. */
function laufzeitStub(eintrag: Omit<ZustandsEintrag, "name" | "seit">) {
  let aktuell: Omit<ZustandsEintrag, "name" | "seit"> = eintrag;
  const starts: string[] = [];
  const laufzeit: Laufzeit = {
    starte(name) {
      starts.push(name);
      aktuell = { zustand: "startet" };
    },
    stoppe: () => {},
    stoppeAlle: () => {},
    momentaufnahme: () => [{ name: "alpha", seit: 0, ...aktuell }],
    beobachte: (_h: (e: LaufzeitEreignis) => void) => () => {},
    log: () => ["Quartz baut", "<b>"],
  };
  return {
    laufzeit,
    starts,
    setze: (z: Oberflaechenzustand, rest: Partial<ZustandsEintrag> = {}) => {
      aktuell = { zustand: z, ...rest };
    },
  };
}

async function aufbau(start: Oberflaechenzustand = "laeuft") {
  const quartz = await dummyQuartz();
  const stub = laufzeitStub(
    start === "laeuft"
      ? { zustand: "laeuft", anschluss: { port: quartz.port, wsPort: quartz.wsPort } }
      : start === "abgestuerzt"
        ? { zustand: "abgestuerzt", ursache: "Front-Matter ungültig in a.md <x>" }
        : { zustand: start },
  );
  // freien Port ermitteln; der Proxy prüft den Host gegen seinen Brain-Port
  const sonde = createServer();
  const echt = await lauschen(sonde);
  await new Promise((ok) => sonde.close(ok));
  const host = `localhost:${echt}`;
  const karteMitPort = erzeugeBrainProxy({
    karte: { name: "alpha", titel: "Alpha", port: echt },
    laufzeit: stub.laufzeit,
    portalPort: 39000,
  });
  await new Promise<void>((ok) => karteMitPort.listen(echt, "127.0.0.1", ok));
  return {
    quartz,
    stub,
    host,
    port: echt,
    abfrage: (pfad: string, kopf: Record<string, string> = {}, methode = "GET", body?: string) =>
      new Promise<{ status: number; kopf: Record<string, unknown>; text: string }>((ok, fehler) => {
        const r = request(
          { host: "127.0.0.1", port: echt, path: pfad, method: methode, headers: { host, ...kopf } },
          (a) => {
            const teile: Buffer[] = [];
            a.on("data", (t: Buffer) => teile.push(t));
            a.on("end", () =>
              ok({ status: a.statusCode ?? 0, kopf: a.headers, text: Buffer.concat(teile).toString() }),
            );
          },
        );
        r.on("error", fehler);
        r.end(body);
      }),
    ende: () => {
      karteMitPort.closeAllConnections();
      karteMitPort.close();
      quartz.schliesse();
    },
  };
}

test("laufendes Brain: HTTP wird unverändert durchgereicht (Pfad, Methode, Body, Status, Köpfe)", async () => {
  const a = await aufbau();
  try {
    const seite = await a.abfrage("/seite?x=1");
    assert.equal(seite.status, 200);
    assert.equal(seite.text, "<h1>Seite /seite?x=1</h1>");
    assert.equal(seite.kopf["x-dummy"], "ja");

    const echo = await a.abfrage("/echo", {}, "POST", "nutzlast");
    assert.equal(echo.status, 201);
    assert.equal(echo.text, "nutzlast");
    assert.deepEqual(a.stub.starts, []);
  } finally {
    a.ende();
  }
});

test("Live-Reload-Skript: WebSocket-Host folgt der Seite, Länge stimmt, upstream unkomprimiert", async () => {
  const a = await aufbau();
  try {
    const r = await a.abfrage("/static/resource-after-abc.js?v=1", { "accept-encoding": "gzip, br" });

    assert.equal(r.status, 200);
    assert.match(r.text, /\/\/\$\{location\.host\}/);
    assert.doesNotMatch(r.text, /localhost:\d+/);
    assert.equal(Number(r.kopf["content-length"]), Buffer.byteLength(r.text));
    assert.equal(a.quartz.gesehen.at(-1)?.kopf["accept-encoding"], "identity");
  } finally {
    a.ende();
  }
});

test("HEAD auf das umgeschriebene Skript liefert die Länge des umgeschriebenen Inhalts ohne Body; HEAD sonst ohne Body", async () => {
  const a = await aufbau();
  try {
    const get = await a.abfrage("/static/resource-after-abc.js");
    const head = await a.abfrage("/static/resource-after-abc.js", {}, "HEAD");
    assert.equal(head.status, 200);
    assert.equal(head.text, "");
    assert.equal(head.kopf["content-length"], String(Buffer.byteLength(get.text)));

    const seite = await a.abfrage("/x", {}, "HEAD");
    assert.equal(seite.status, 200);
    assert.equal(seite.text, "");
  } finally {
    a.ende();
  }
});

test("WebSocket wird roh zur internen WS-Instanz getunnelt (Live-Reload-Nachricht kommt an)", async () => {
  const a = await aufbau();
  try {
    const nachricht = await new Promise<string>((ok, fehler) => {
      const ws = new WebSocket(`ws://127.0.0.1:${a.port}/`, { headers: { host: a.host } } as never);
      ws.addEventListener("message", (e) => {
        ok(String(e.data));
        ws.close();
      });
      ws.addEventListener("error", () => fehler(new Error("WebSocket-Fehler")));
    });
    assert.equal(nachricht, "rebuild");
  } finally {
    a.ende();
  }
});

test("WebSocket mit fremdem Origin wird abgewiesen", async () => {
  const a = await aufbau();
  try {
    const status = await new Promise<number>((ok, fehler) => {
      const r = request({
        host: "127.0.0.1",
        port: a.port,
        headers: {
          host: a.host,
          origin: "http://boese.example",
          connection: "Upgrade",
          upgrade: "websocket",
          "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
          "sec-websocket-version": "13",
        },
      });
      r.on("response", (res) => ok(res.statusCode ?? 0));
      r.on("upgrade", () => ok(101));
      r.on("error", fehler);
      r.end();
    });
    assert.equal(status, 403);
  } finally {
    a.ende();
  }
});

test("falscher Host wird abgewiesen (DNS-Rebinding), auch ohne Start", async () => {
  const a = await aufbau("gestoppt");
  try {
    const r = await a.abfrage("/", { ...SEITE, host: "boese.example" });
    assert.equal(r.status, 403);
    assert.deepEqual(a.stub.starts, []);
  } finally {
    a.ende();
  }
});

test("gestopptes Brain: echter Seitenaufruf startet es und zeigt das Wartebild mit Log und Polling", async () => {
  const a = await aufbau("gestoppt");
  try {
    const r = await a.abfrage("/", SEITE);

    assert.deepEqual(a.stub.starts, ["alpha"]);
    assert.equal(r.status, 503);
    assert.match(String(r.kopf["content-type"]), /text\/html/);
    assert.match(r.text, /startet/);
    assert.match(r.text, /Quartz baut\n&lt;b&gt;/);
    assert.match(r.text, /\/\.brain-portal\/zustand/);
    assert.doesNotMatch(r.text, /portal-token/i);
    assert.doesNotMatch(r.text, /data-aktion/);
  } finally {
    a.ende();
  }
});

test("Aufrufe, die keine Seitennavigation sind, starten nichts und liefern keine Seite", async () => {
  const a = await aufbau("gestoppt");
  try {
    const faelle: [string, Record<string, string>, string][] = [
      ["Bild", { accept: "image/avif,image/webp,*/*", "sec-fetch-dest": "image" }, "GET"],
      ["Skript", { accept: "*/*", "sec-fetch-dest": "script" }, "GET"],
      ["fetch ohne Dest", { accept: "text/html" }, "GET"],
      ["Prefetch (Sec-Purpose)", { ...SEITE, "sec-purpose": "prefetch" }, "GET"],
      ["Prefetch (Purpose)", { ...SEITE, purpose: "prefetch" }, "GET"],
      ["Seite per HEAD", SEITE, "HEAD"],
      ["Seite per POST", SEITE, "POST"],
      ["Dest empty", { accept: "text/html", "sec-fetch-dest": "empty" }, "GET"],
    ];
    for (const [name, kopf, methode] of faelle) {
      const r = await a.abfrage("/", kopf, methode);
      assert.equal(r.status, 503, name);
      assert.doesNotMatch(r.text, /<html/, name);
    }
    assert.deepEqual(a.stub.starts, []);
  } finally {
    a.ende();
  }
});

test("iframe-Navigation startet ebenfalls; ein Brain im Start wird nicht erneut gestartet", async () => {
  const a = await aufbau("gestoppt");
  try {
    await a.abfrage("/", { ...SEITE, "sec-fetch-dest": "iframe" });
    await a.abfrage("/", SEITE);
    assert.deepEqual(a.stub.starts, ["alpha"]);
  } finally {
    a.ende();
  }
});

test("abgestürztes Brain: Fehlerseite mit Ursache und Log; ein Seitenaufruf startet nicht neu", async () => {
  const a = await aufbau("abgestuerzt");
  try {
    const r = await a.abfrage("/", SEITE);

    assert.equal(r.status, 503);
    assert.match(r.text, /abgestürzt/);
    assert.match(r.text, /Front-Matter ungültig in a\.md &lt;x&gt;/);
    assert.match(r.text, /Quartz baut/);
    assert.doesNotMatch(r.text, /data-aktion/);
    assert.deepEqual(a.stub.starts, []);

    const bild = await a.abfrage("/logo.png", { accept: "image/*", "sec-fetch-dest": "image" });
    assert.equal(bild.status, 503);
    assert.match(bild.text, /abgestürzt: Front-Matter ungültig/);
  } finally {
    a.ende();
  }
});

test("Zustandspfad liefert Zustand, Ursache und Log und startet nie", async () => {
  const a = await aufbau("gestoppt");
  try {
    const r = await a.abfrage("/.brain-portal/zustand", SEITE);
    assert.equal(r.status, 200);
    assert.deepEqual(JSON.parse(r.text), { zustand: "gestoppt", zeilen: ["Quartz baut", "<b>"] });
    assert.deepEqual(a.stub.starts, []);

    a.stub.setze("abgestuerzt", { ursache: "kaputt" });
    assert.equal(JSON.parse((await a.abfrage("/.brain-portal/zustand")).text).ursache, "kaputt");
  } finally {
    a.ende();
  }
});

test("nach dem Wechsel auf läuft reicht der Proxy durch", async () => {
  const a = await aufbau("startet");
  try {
    assert.equal((await a.abfrage("/", SEITE)).status, 503);
    a.stub.setze("laeuft", { anschluss: { port: a.quartz.port, wsPort: a.quartz.wsPort } });
    assert.equal((await a.abfrage("/", SEITE)).text, "<h1>Seite /</h1>");
  } finally {
    a.ende();
  }
});

test("fremde Webseiten starten kein Brain: nur Sec-Fetch-Site none, same-origin oder same-site startet", async () => {
  const a = await aufbau("gestoppt");
  try {
    for (const site of ["cross-site", undefined]) {
      const kopf: Record<string, string> = { ...SEITE, "sec-fetch-dest": "iframe" };
      if (site) kopf["sec-fetch-site"] = site;
      else delete kopf["sec-fetch-site"];
      const r = await a.abfrage("/", kopf);
      assert.equal(r.status, 503, String(site));
      assert.match(r.text, /<html/);
      assert.match(r.text, /Quartz baut/);
    }
    // auch das Polling der Seite startet nichts
    await a.abfrage("/.brain-portal/zustand", {
      accept: "*/*",
      "sec-fetch-site": "same-origin",
      "sec-fetch-dest": "empty",
    });
    assert.deepEqual(a.stub.starts, []);

    for (const site of ["same-site", "none", "same-origin"]) {
      a.stub.setze("gestoppt");
      await a.abfrage("/", { ...SEITE, "sec-fetch-dest": "iframe", "sec-fetch-site": site });
      assert.deepEqual(a.stub.starts.length > 0, true, site);
      a.stub.starts.length = 0;
    }
  } finally {
    a.ende();
  }
});

test("Seiten des Proxys und durchgereichte Antworten dürfen nur im Portal gerahmt werden (frame-ancestors)", async () => {
  const gestoppt = await aufbau("gestoppt");
  const laeuft = await aufbau();
  try {
    const erwartet = "frame-ancestors http://localhost:39000 http://127.0.0.1:39000 http://[::1]:39000";
    assert.equal((await gestoppt.abfrage("/", SEITE)).kopf["content-security-policy"], erwartet);
    assert.equal((await laeuft.abfrage("/x")).kopf["content-security-policy"], erwartet);
    assert.equal((await laeuft.abfrage("/static/resource-after-abc.js")).kopf["content-security-policy"], erwartet);
  } finally {
    gestoppt.ende();
    laeuft.ende();
  }
});

/** Proxy auf freiem Port mit beliebigem Laufzeit-Stub; ohne Dummy-Quartz. */
async function proxyAuf(laufzeit: Laufzeit) {
  const sonde = createServer();
  const port = await lauschen(sonde);
  await new Promise((ok) => sonde.close(ok));
  const tor = erzeugeBrainProxy({ karte: { name: "alpha", titel: "Alpha", port }, laufzeit, portalPort: 39000 });
  await new Promise<void>((ok) => tor.listen(port, "127.0.0.1", ok));
  return {
    port,
    ende: () => {
      tor.closeAllConnections();
      tor.close();
    },
  };
}

function anfrage(port: number, pfad: string): Promise<{ status: number; text: string }> {
  return new Promise((ok, fehl) => {
    const r = request({ host: "127.0.0.1", port, path: pfad, headers: { host: `localhost:${port}` } }, (a) => {
      const teile: Buffer[] = [];
      a.on("data", (t: Buffer) => teile.push(t));
      a.on("end", () => ok({ status: a.statusCode ?? 0, text: Buffer.concat(teile).toString() }));
    });
    r.on("error", fehl);
    r.end();
  });
}

test("Brain-Proxy sollte bei einem Brain, das laut Laufzeit läuft, aber nicht antwortet, mit 502 antworten", async (t) => {
  const sonde = createServer();
  const tot = await lauschen(sonde);
  await new Promise((ok) => sonde.close(ok));
  const { laufzeit } = laufzeitStub({ zustand: "laeuft", anschluss: { port: tot, wsPort: tot } });
  const tor = await proxyAuf(laufzeit);
  t.after(tor.ende);

  const antwort = await anfrage(tor.port, "/seite");

  assert.equal(antwort.status, 502);
  assert.equal(antwort.text, "Brain nicht erreichbar.");
});

test("Brain-Proxy sollte bei einem Fehler in der Laufzeit mit 500 antworten und erreichbar bleiben", async (t) => {
  const gemeldet: string[] = [];
  t.mock.method(console, "error", (...meldung: unknown[]) => gemeldet.push(meldung.join(" ")));
  const laufzeit: Laufzeit = {
    ...laufzeitStub({ zustand: "laeuft" }).laufzeit,
    momentaufnahme: () => {
      throw new Error("Zustand kaputt");
    },
  };
  const tor = await proxyAuf(laufzeit);
  t.after(tor.ende);

  const erste = await anfrage(tor.port, "/seite");
  const zweite = await anfrage(tor.port, "/seite");

  assert.equal(erste.status, 500);
  assert.equal(erste.text, "Interner Fehler.");
  assert.equal(zweite.status, 500);
  assert.ok(
    gemeldet.some((zeile) => zeile.includes("Zustand kaputt")),
    gemeldet.join("\n"),
  );
});
