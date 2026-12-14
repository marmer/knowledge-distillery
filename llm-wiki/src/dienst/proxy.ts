// Brain-Proxy (ADR 0009, #401): hält einen veröffentlichten Brain-Port dauerhaft und reicht HTTP und WebSocket an die
// interne Quartz-Instanz durch, solange das Brain läuft. Sonst liefert er ein Wartebild (startet) oder eine Fehlerseite
// mit Ursache und Log (abgestürzt), statt dass der Browser „Verbindung abgelehnt“ zeigt. Ein echter Seitenaufruf auf ein
// gestopptes Brain startet es; Stoppen geht nie über den Proxy. Kleine Schnittstelle (eine Fabrik, ein Node-Server);
// dahinter: Host- und Origin-Prüfung, Seitenaufruf-Erkennung, Umschreiben des Live-Reload-Skripts, Upgrade-Tunnel.
import {
  createServer,
  request,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { connect, type Socket } from "node:net";
import { lokaleAdressen } from "./lokal.ts";
import type { Laufzeit, ZustandsEintrag } from "../laufzeit/supervisor.ts";
import { fehlerseite, type LesbareKarte, proxySeite, wartebild, ZUSTAND_PFAD } from "./seite.ts";

/** Text, der im Live-Reload-Skript von Quartz an die Stelle des festen WebSocket-Hosts tritt. Er steht dort in einem
 *  Template-Literal und wird im Browser ausgewertet; hier ist es bewusst ein einfacher String ohne Platzhalter. */
// biome-ignore lint/suspicious/noTemplateCurlyInString: gewollt, der Ausdruck wird erst im Browser ausgewertet
const BROWSER_HOST_AUSDRUCK = "//${location.host}";
const SKRIPT_PFAD = /^\/static\/resource-after-[^/]*\.js$/;

export type ProxyOptionen = {
  karte: LesbareKarte;
  laufzeit: Laufzeit;
  /** Port des Portals (für den Verweis auf die Steuerung in Warte- und Fehlerseite). */
  portalPort: number;
};

type Kopf = IncomingHttpHeaders;

/** Echte Seitennavigation: GET, Accept text/html, Sec-Fetch-Dest document oder iframe, kein Prefetch. Nur sie startet. */
export function istSeitenaufruf(methode: string, kopf: Kopf): boolean {
  if (methode !== "GET") return false;
  if (!String(kopf.accept ?? "").includes("text/html")) return false;
  const ziel = String(kopf["sec-fetch-dest"] ?? "");
  if (ziel !== "document" && ziel !== "iframe") return false;
  const vorab = [kopf["sec-purpose"], kopf.purpose, kopf["x-purpose"], kopf["x-moz"]].map((w) =>
    String(w ?? "").toLowerCase(),
  );
  return !vorab.some((w) => w.includes("prefetch") || w.includes("prerender") || w.includes("preview"));
}

/** Nur eigene Navigation (Lesezeichen, Eingabe, Portal auf anderem localhost-Port) startet; fremde Seiten nie. */
const STARTENDE_HERKUNFT = new Set(["none", "same-origin", "same-site"]);

export function erzeugeBrainProxy(opt: ProxyOptionen): Server {
  const { karte, laufzeit, portalPort } = opt;
  const { hosts, origins } = lokaleAdressen(karte.port);
  const eintrag = (): ZustandsEintrag | undefined => laufzeit.momentaufnahme().find((e) => e.name === karte.name);

  const hostOk = (kopf: Kopf) => kopf.host !== undefined && hosts.has(kopf.host.toLowerCase());
  const originOk = (kopf: Kopf) => kopf.origin === undefined || origins.has(kopf.origin.toLowerCase());

  const rahmen = `frame-ancestors ${lokaleAdressen(portalPort).rahmenQuellen}`;

  const klartext = (res: ServerResponse, status: number, text: string) => {
    res.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
    res.end(text);
  };

  function seite(res: ServerResponse, methode: string, e: ZustandsEintrag | undefined) {
    const zustand = e?.zustand ?? "gestoppt";
    const zeilen = laufzeit.log(karte.name);
    const inhalt =
      zustand === "abgestuerzt" ? fehlerseite(karte, e?.ursache, zeilen, false) : wartebild(karte, zeilen, false);
    res.writeHead(503, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": "2",
      "content-security-policy": rahmen,
    });
    res.end(methode === "HEAD" ? undefined : proxySeite(karte, zustand, inhalt, portalPort));
  }

  function nichtBereit(req: IncomingMessage, res: ServerResponse) {
    const methode = req.method ?? "GET";
    if (istSeitenaufruf(methode, req.headers)) {
      let e = eintrag();
      if (e?.zustand === "gestoppt" && STARTENDE_HERKUNFT.has(String(req.headers["sec-fetch-site"] ?? ""))) {
        laufzeit.starte(karte.name);
        e = eintrag();
      }
      return seite(res, methode, e);
    }
    const e = eintrag();
    const grund =
      e?.zustand === "abgestuerzt"
        ? `Brain ${karte.name} ist abgestürzt: ${e.ursache ?? "Ursache unbekannt"}`
        : `Brain ${karte.name} läuft nicht (${e?.zustand ?? "gestoppt"}). Seite im Browser aufrufen oder im Portal starten.`;
    klartext(res, 503, grund);
  }

  /** Das Live-Reload-Skript von Quartz trägt den WebSocket-Host fest; es folgt hier der Seite (selber Port). */
  function umgeschriebenesSkript(req: IncomingMessage, res: ServerResponse, ziel: { port: number; wsPort: number }) {
    const methode = req.method === "HEAD" ? "HEAD" : "GET";
    const kopf: Kopf = { ...req.headers, "accept-encoding": "identity" };
    for (const k of ["if-none-match", "if-modified-since", "if-range", "range"]) delete kopf[k];
    const up = request({ host: "127.0.0.1", port: ziel.port, method: "GET", path: req.url, headers: kopf }, (ures) => {
      const stuecke: Buffer[] = [];
      ures.on("data", (s: Buffer) => stuecke.push(s));
      ures.on("end", () => {
        const roh = Buffer.concat(stuecke);
        const status = ures.statusCode ?? 502;
        const antwortKopf = { ...ures.headers };
        let body = roh;
        if (status === 200) {
          body = Buffer.from(roh.toString("utf8").replaceAll(`//localhost:${ziel.wsPort}`, BROWSER_HOST_AUSDRUCK));
          for (const k of ["etag", "last-modified", "content-encoding", "accept-ranges"]) delete antwortKopf[k];
          antwortKopf["cache-control"] = "no-store";
        }
        if (!antwortKopf["content-security-policy"]) antwortKopf["content-security-policy"] = rahmen;
        antwortKopf["content-length"] = String(body.length);
        delete antwortKopf["transfer-encoding"];
        res.writeHead(status, antwortKopf);
        res.end(methode === "HEAD" ? undefined : body);
      });
      ures.on("error", () => res.destroy());
    });
    up.on("error", () => klartext(res, 502, "Brain nicht erreichbar."));
    up.end();
  }

  function durchreichen(req: IncomingMessage, res: ServerResponse, ziel: { port: number }) {
    const up = request(
      { host: "127.0.0.1", port: ziel.port, method: req.method, path: req.url, headers: req.headers },
      (ures) => {
        res.writeHead(ures.statusCode ?? 502, {
          ...ures.headers,
          ...(ures.headers["content-security-policy"] ? {} : { "content-security-policy": rahmen }),
        });
        ures.pipe(res);
        ures.on("error", () => res.destroy());
      },
    );
    up.on("error", () => {
      if (res.headersSent) res.destroy();
      else klartext(res, 502, "Brain nicht erreichbar.");
    });
    req.pipe(up);
  }

  const server = createServer((req, res) => {
    try {
      if (!hostOk(req.headers)) return klartext(res, 403, "Falscher Host: das Brain antwortet nur auf localhost.");
      const pfad = (req.url ?? "/").split("?")[0] ?? "/";
      const methode = req.method ?? "GET";
      if (pfad === ZUSTAND_PFAD && (methode === "GET" || methode === "HEAD")) {
        const e = eintrag();
        res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        return void res.end(
          methode === "HEAD"
            ? undefined
            : JSON.stringify({
                zustand: e?.zustand ?? "gestoppt",
                ...(e?.ursache === undefined ? {} : { ursache: e.ursache }),
                zeilen: laufzeit.log(karte.name),
              }),
        );
      }
      const e = eintrag();
      if (e?.zustand !== "laeuft" || !e.anschluss) return nichtBereit(req, res);
      if ((methode === "GET" || methode === "HEAD") && SKRIPT_PFAD.test(pfad)) {
        return umgeschriebenesSkript(req, res, e.anschluss);
      }
      durchreichen(req, res, e.anschluss);
    } catch (fehler) {
      console.error(`Brain-Port ${karte.port} (${karte.name}): ${(fehler as Error).message}`);
      if (!res.headersSent) klartext(res, 500, "Interner Fehler.");
      else res.destroy();
    }
  });

  // WebSocket (Live-Reload): Upgrade-Anfragen roh zur internen WS-Instanz tunneln, nur mit Host und Origin der Seite.
  server.on("upgrade", (req: IncomingMessage, client: Socket, head: Buffer) => {
    const ab = (status: string) => {
      client.end(`HTTP/1.1 ${status}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`);
    };
    client.on("error", () => client.destroy());
    if (!hostOk(req.headers) || !originOk(req.headers)) return ab("403 Forbidden");
    const e = eintrag();
    if (e?.zustand !== "laeuft" || !e.anschluss) return ab("503 Service Unavailable");
    const up = connect(e.anschluss.wsPort, "127.0.0.1", () => {
      const kopf = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) kopf.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      up.write(`${kopf.join("\r\n")}\r\n\r\n`);
      if (head.length > 0) up.write(head);
      client.pipe(up);
      up.pipe(client);
    });
    const zu = () => {
      client.destroy();
      up.destroy();
    };
    up.on("error", zu);
    client.on("close", zu);
    up.on("close", zu);
  });
  return server;
}
