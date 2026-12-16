// Handler des Portal-Dienstes (ADR 0009): nimmt Anfrage-Objekte und liefert Antwort-Objekte, ohne Socket. Lesend und
// frei: die Seite (nur mit richtigem Host, sie trägt das Token), Zustand, Zustandsstrom (Server-Sent Events), Log.
// Ändernd (Zugriffsschutz): Start und Stopp je Brain, alle stoppen, Schalter autostart je Brain.
import type { Laufzeit, ZustandsEintrag } from "../laufzeit/supervisor.ts";
import { type Karte, portalSeite } from "./seite.ts";
import type { Kopfzeilen, Zugriffsschutz } from "./zugriffsschutz.ts";

export type Anfrage = { methode: string; pfad: string; kopf: Kopfzeilen };

export type Antwort =
  | { status: number; kopf: Record<string, string>; text: string }
  /** Offener Strom: `strom` bekommt eine Schreibfunktion und gibt die Abmeldung zurück (Verbindung geschlossen). */
  | { status: number; kopf: Record<string, string>; strom: (schreibe: (text: string) => void) => () => void };

const JSON_KOPF = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const json = (status: number, wert: unknown): Antwort => ({ status, kopf: JSON_KOPF, text: JSON.stringify(wert) });
const klartext = (status: number, text: string): Antwort => ({
  status,
  kopf: { "content-type": "text/plain; charset=utf-8" },
  text,
});

const BRAIN_AKTION = /^\/api\/brains\/([^/]+)\/(start|stop)$/;
const AUTOSTART_AKTION = /^\/api\/brains\/([^/]+)\/autostart\/(an|aus)$/;
const LOG_PFAD = /^\/api\/log\/([^/]+)$/;

/** Dekodiert einen Pfadteil; undefined bei fehlerhafter Kodierung (statt zu werfen). */
function namensteil(roh: string): string | undefined {
  try {
    return decodeURIComponent(roh);
  } catch {
    return undefined;
  }
}

/** Seam für den Schalter autostart: liest und schreibt die Registry (Adapter in start.ts; im Test ein Fake).
 * `gesetzt` ist undefined für Brains ohne Registry-Eintrag (Beispiel-Instanz): dort gibt es keinen Schalter. */
export interface Autostart {
  gesetzt(name: string): boolean | undefined;
  /** Wirft, wenn die Registry sich nicht schreiben lässt. */
  setze(name: string, an: boolean): void;
}

export function erzeugeHandler(opt: {
  karten: Karte[];
  laufzeit: Laufzeit;
  schutz: Zugriffsschutz;
  autostart?: Autostart;
}) {
  const { karten, laufzeit, schutz, autostart } = opt;
  // Nur lesbare Brains sind der Laufzeit bekannt; Hinweis-Karten haben keinen Prozess.
  const bekannt = new Set(karten.flatMap((k) => ("hinweis" in k ? [] : [k.name])));
  const oeffentlich = (e: ZustandsEintrag) => ({
    name: e.name,
    zustand: e.zustand,
    ...(e.ursache === undefined ? {} : { ursache: e.ursache }),
    seit: e.seit,
  });

  const autostartStand = (): Record<string, boolean> =>
    Object.fromEntries(
      [...bekannt].flatMap((n) => {
        const wert = autostart?.gesetzt(n);
        return wert === undefined ? [] : [[n, wert]];
      }),
    );

  const startseite = (): Antwort => ({
    status: 200,
    kopf: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-frame-options": "DENY",
    },
    text: portalSeite(
      karten,
      laufzeit.momentaufnahme(),
      schutz.token,
      Object.fromEntries([...bekannt].map((n) => [n, laufzeit.log(n)])),
      autostart ? autostartStand() : undefined,
    ),
  });

  const zustandsstrom = (): Antwort => ({
    status: 200,
    kopf: { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" },
    strom(schreibe) {
      const sende = (wert: unknown) => schreibe(`data: ${JSON.stringify(wert)}\n\n`);
      sende(laufzeit.momentaufnahme().map(oeffentlich));
      return laufzeit.beobachte((e) => {
        if (e.art === "zustand") sende(oeffentlich(e.eintrag));
      });
    },
  });

  const logAntwort = (roh: string): Antwort => {
    const name = namensteil(roh);
    if (name === undefined) return klartext(400, "Ungültiger Brain-Name.");
    return bekannt.has(name) ? json(200, { name, zeilen: laufzeit.log(name) }) : klartext(404, "Unbekanntes Brain.");
  };

  /** Lesende Aufrufe (GET, HEAD): frei, nur mit richtigem Host. */
  const lesen = (pfad: string): Antwort => {
    if (pfad === "/") return startseite();
    if (pfad === "/api/zustand") return json(200, laufzeit.momentaufnahme().map(oeffentlich));
    if (pfad === "/api/ereignisse") return zustandsstrom();
    const log = LOG_PFAD.exec(pfad);
    if (log) return logAntwort(log[1] as string);
    return klartext(404, "Nicht gefunden.");
  };

  const autostartAntwort = (roh: string, an: boolean): Antwort => {
    const brain = namensteil(roh);
    if (brain === undefined) return klartext(400, "Ungültiger Brain-Name.");
    if (!bekannt.has(brain) || autostart?.gesetzt(brain) === undefined) return klartext(404, "Unbekanntes Brain.");
    try {
      autostart.setze(brain, an);
    } catch (fehler) {
      return klartext(500, `Registry nicht beschreibbar: ${(fehler as Error).message}`);
    }
    return json(200, { name: brain, autostart: autostart.gesetzt(brain) });
  };

  const brainAntwort = (roh: string, aktion: "start" | "stop"): Antwort => {
    const name = namensteil(roh);
    if (name === undefined) return klartext(400, "Ungültiger Brain-Name.");
    if (!bekannt.has(name)) return klartext(404, "Unbekanntes Brain.");
    if (aktion === "start") laufzeit.starte(name);
    else laufzeit.stoppe(name);
    return json(
      200,
      laufzeit
        .momentaufnahme()
        .filter((e) => e.name === name)
        .map(oeffentlich),
    );
  };

  /** Ändernde Aufrufe (POST): Zugriffsschutz mit Origin und Token, dann Start, Stopp, alle stoppen, Schalter. */
  const aendern = (anfrage: Anfrage, pfad: string): Antwort => {
    const aendernd =
      anfrage.methode === "POST" &&
      (pfad === "/api/stop-alle" || BRAIN_AKTION.test(pfad) || AUTOSTART_AKTION.test(pfad));
    if (!aendernd) return klartext(anfrage.methode === "POST" ? 404 : 405, "Nicht erlaubt.");
    const abweisung = schutz.pruefeAendernd(anfrage.kopf);
    if (abweisung) return klartext(abweisung.status, abweisung.grund);

    if (pfad === "/api/stop-alle") {
      laufzeit.stoppeAlle();
      return json(200, laufzeit.momentaufnahme().map(oeffentlich));
    }
    const schalter = AUTOSTART_AKTION.exec(pfad);
    if (schalter) return autostartAntwort(schalter[1] as string, schalter[2] === "an");
    const treffer = BRAIN_AKTION.exec(pfad) as RegExpExecArray;
    return brainAntwort(treffer[1] as string, treffer[2] as "start" | "stop");
  };

  return function behandle(anfrage: Anfrage): Antwort {
    const pfad = anfrage.pfad.split("?")[0] ?? "";
    // Host für jede Anfrage (gegen DNS-Rebinding, auch beim Lesen); Origin und Token nur beim Ändern.
    const fremderHost = schutz.pruefeHost(anfrage.kopf);
    if (fremderHost) return klartext(fremderHost.status, fremderHost.grund);
    const lesend = anfrage.methode === "GET" || anfrage.methode === "HEAD";
    return lesend ? lesen(pfad) : aendern(anfrage, pfad);
  };
}
