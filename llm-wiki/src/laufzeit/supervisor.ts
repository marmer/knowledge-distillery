// Brain-Laufzeit (Supervisor, ADR 0009): startet, stoppt und beobachtet die Oberflächen-Prozesse der Brains und ist
// die einzige Quelle des Oberflächen-Zustands. Kleine Schnittstelle: starten und stoppen (idempotent), Momentaufnahme,
// Beobachter, Log je Brain; dazu der Hinweis „Datei geändert“ als Ereignis an die Beobachter. Dahinter die reine
// Zustandsmaschine (zustand.ts) und diese dünne Hülle. Zwei Seams mit je zwei Adaptern: Prozessstarter (Quartz,
// Dummy-Skript) und Dateiwächter (Dateisystem, Fake); dazu die Uhr (echt, Fake).
import { ursacheAusLog } from "./ursache.ts";
import { type Aktion, anfang, type Ereignis, type Modell, type Oberflaechenzustand, schritt } from "./zustand.ts";

export type { Oberflaechenzustand };

/** Ein Brain, wie die Laufzeit es kennt: Name, Inhalt (zu beobachten) und Konfiguration der Oberfläche. */
export type BrainSpec = {
  name: string;
  inhalt: string;
  konfiguration: string;
  /** Startfrist dieses Brains in ms; ohne Angabe gilt `startFristMs` der Laufzeit-Optionen (Standard 120_000). */
  startFristMs?: number;
};

/** Interne, nicht veröffentlichte Ports einer Instanz (Quartz und Live-Reload); vergibt der Supervisor je Lauf. */
export type Anschluss = { port: number; wsPort: number };

/** Seam Prozessstarter: startet die Oberfläche eines Brains und meldet Bereitschaft, Logzeilen und Ende. */
export interface Prozessstarter {
  starte(brain: BrainSpec, anschluss: Anschluss, hoerer: ProzessHoerer): Prozess;
}
export type ProzessHoerer = {
  bereit(): void;
  zeile(text: string): void;
  /** Der Prozess ist zu Ende (von selbst oder nach beende()); `ursache` ist ein kurzer Text. */
  beendet(ursache: string): void;
};
export interface Prozess {
  beende(): void;
}

/** Seam Dateiwächter: meldet Änderungen unter einem Ordner; der Rückgabewert beendet die Beobachtung. */
export interface Dateiwaechter {
  beobachte(ordner: string, bei: (pfad: string) => void): () => void;
}

/** Seam Uhr: Zeit und Fristen (in Tests ein Fake, der von Hand vorgestellt wird). */
export interface Uhr {
  jetzt(): number;
  /** Ruft `fn` nach `ms` auf; der Rückgabewert bricht die Frist ab. */
  nach(ms: number, fn: () => void): () => void;
}

export const echteUhr: Uhr = {
  jetzt: () => Date.now(),
  nach(ms, fn) {
    const t = setTimeout(fn, ms);
    return () => clearTimeout(t);
  },
};

export type ZustandsEintrag = {
  name: string;
  zustand: Oberflaechenzustand;
  ursache?: string;
  /** Zeitpunkt (Uhr) des letzten Zustandswechsels. */
  seit: number;
  /** Interner Anschluss der laufenden oder startenden Instanz (für den Proxy); sonst nicht gesetzt. */
  anschluss?: Anschluss;
};

export type LaufzeitEreignis =
  | { art: "zustand"; eintrag: ZustandsEintrag }
  | { art: "datei"; name: string; pfad: string };

export interface Laufzeit {
  /** Startet die Oberfläche; ohne Wirkung, wenn sie schon startet oder läuft. Wirft bei unbekanntem Namen. */
  starte(name: string): void;
  /** Stoppt die Oberfläche (auch mitten im Start); ohne Wirkung, wenn sie gestoppt ist. */
  stoppe(name: string): void;
  stoppeAlle(): void;
  momentaufnahme(): ZustandsEintrag[];
  /** Meldet Zustandswechsel und Dateiänderungen; der Rückgabewert meldet ab. */
  beobachte(hoerer: (ereignis: LaufzeitEreignis) => void): () => void;
  /** Die letzten Logzeilen des Brains (ältere zuerst); wirft bei unbekanntem Namen. */
  log(name: string): string[];
}

export type LaufzeitOptionen = {
  brains: BrainSpec[];
  starter: Prozessstarter;
  waechter: Dateiwaechter;
  uhr?: Uhr;
  /** Wie lange ein Start höchstens dauern darf, bis er als abgestürzt gilt; pro Brain über `BrainSpec.startFristMs` überschreibbar. */
  startFristMs?: number;
  logZeilen?: number;
  /** Erster interner Port; je Lauf werden zwei fortlaufende vergeben. */
  ersterAnschluss?: number;
  /** Wartezeit nach einer Dateiänderung im Absturz, damit mehrere Schreibvorgänge einen Neustart ergeben. */
  entprellungMs?: number;
  /** Backoff nach wiederholten Fehlstarts: die Wartezeit verdoppelt sich ab dem zweiten Absturz in Folge bis zum Höchstwert. */
  backoffBasisMs?: number;
  backoffMaxMs?: number;
  /** Ein Lauf, der so lange bereit war, beendet die Serie der Fehlstarts. */
  stabilMs?: number;
};

type Brainstand = {
  spec: BrainSpec;
  modell: Modell;
  seit: number;
  log: string[];
  anschluss?: Anschluss;
  prozess?: Prozess;
  fristAbbruch?: () => void;
  beobachtungEnde?: () => void;
  /** Abstürze in Folge ohne stabilen Lauf dazwischen (bestimmt den Backoff). */
  serie: number;
  bereitSeit?: number;
  abgestuerztAm?: number;
  /** Eine Datei hat sich geändert, seit der laufende Start begann (die Korrektur kam vielleicht zu spät). */
  geaendert: boolean;
  neustartAbbruch?: () => void;
};

export function erzeugeLaufzeit(opt: LaufzeitOptionen): Laufzeit {
  const uhr = opt.uhr ?? echteUhr;
  // Engine-Default 120 s; ein Brain kann die Frist über BrainSpec.startFristMs (aus oberflaeche.startFristSekunden) anheben.
  const startFrist = opt.startFristMs ?? 120_000;
  const maxZeilen = opt.logZeilen ?? 200;
  const entprellung = opt.entprellungMs ?? 500;
  const backoffBasis = opt.backoffBasisMs ?? 2000;
  const backoffMax = opt.backoffMaxMs ?? 60_000;
  const stabil = opt.stabilMs ?? 30_000;
  const anschlussBasis = opt.ersterAnschluss ?? 42000;
  let naechster = 0;
  const staende = new Map<string, Brainstand>(
    opt.brains.map((spec) => [
      spec.name,
      { spec, modell: anfang, seit: uhr.jetzt(), log: [], serie: 0, geaendert: false },
    ]),
  );
  const hoerer = new Set<(e: LaufzeitEreignis) => void>();

  const stand = (name: string): Brainstand => {
    const s = staende.get(name);
    if (!s) throw new Error(`Unbekanntes Brain: ${name}`);
    return s;
  };
  const eintrag = (s: Brainstand): ZustandsEintrag => ({
    name: s.spec.name,
    zustand: s.modell.zustand,
    ...(s.modell.ursache === undefined ? {} : { ursache: s.modell.ursache }),
    seit: s.seit,
    ...(s.anschluss && (s.modell.zustand === "startet" || s.modell.zustand === "laeuft")
      ? { anschluss: s.anschluss }
      : {}),
  });
  const melde = (e: LaufzeitEreignis) => {
    // Kopie: ein Hörer, der sich während der Meldung an- oder abmeldet, wirkt erst ab dem nächsten Ereignis.
    const aktuelle = [...hoerer];
    for (const h of aktuelle) h(e);
  };
  const schreibeLog = (s: Brainstand, zeile: string) => {
    s.log.push(zeile);
    if (s.log.length > maxZeilen) s.log.splice(0, s.log.length - maxZeilen);
  };

  function verarbeite(s: Brainstand, ereignis: Ereignis): void {
    const vorher = s.modell.zustand;
    const { modell, aktionen } = schritt(s.modell, ereignis);
    s.modell = modell;
    if (vorher !== modell.zustand) s.seit = uhr.jetzt();
    if (vorher !== modell.zustand) beimWechsel(s, vorher, modell.zustand);
    for (const aktion of aktionen) fuehreAus(s, aktion);
    if (modell.zustand !== "startet") {
      s.fristAbbruch?.();
      s.fristAbbruch = undefined;
    }
    if (vorher !== modell.zustand) melde({ art: "zustand", eintrag: eintrag(s) });
  }

  function beimWechsel(s: Brainstand, vorher: Oberflaechenzustand, nachher: Oberflaechenzustand): void {
    if (vorher === "abgestuerzt") {
      s.neustartAbbruch?.();
      s.neustartAbbruch = undefined;
    }
    if (nachher === "startet") s.geaendert = false;
    if (nachher === "laeuft") s.bereitSeit = uhr.jetzt();
    if (nachher !== "abgestuerzt") return;
    const stabilGelaufen = s.bereitSeit !== undefined && uhr.jetzt() - s.bereitSeit >= stabil;
    s.serie = stabilGelaufen ? 1 : s.serie + 1;
    s.bereitSeit = undefined;
    s.abgestuerztAm = uhr.jetzt();
    // Die Korrektur kam schon während des Starts: nicht auf die nächste Änderung warten.
    if (s.geaendert) planeNeustart(s);
  }

  /** Wartezeit bis zum nächsten selbsttätigen Neustart: Entprellung, beim wiederholten Fehlstart zusätzlich Backoff. */
  function wartezeit(s: Brainstand): number {
    const backoff = s.serie <= 1 ? 0 : Math.min(backoffMax, backoffBasis * 2 ** (s.serie - 2));
    const frei = (s.abgestuerztAm ?? uhr.jetzt()) + backoff - uhr.jetzt();
    return Math.max(entprellung, frei);
  }

  /** Neustart nach einer Dateiänderung im Absturz; ein bereits geplanter Neustart bleibt bestehen. */
  function planeNeustart(s: Brainstand): void {
    if (s.neustartAbbruch) return;
    s.neustartAbbruch = uhr.nach(wartezeit(s), () => {
      s.neustartAbbruch = undefined;
      verarbeite(s, { art: "start" });
    });
  }

  function beiDatei(s: Brainstand, pfad: string): void {
    melde({ art: "datei", name: s.spec.name, pfad });
    if (s.modell.zustand === "abgestuerzt") planeNeustart(s);
    else if (s.modell.zustand === "startet") s.geaendert = true;
  }

  function fuehreAus(s: Brainstand, aktion: Aktion): void {
    switch (aktion.art) {
      case "starteProzess": {
        const lauf = aktion.lauf;
        s.log = [];
        s.anschluss = { port: anschlussBasis + naechster, wsPort: anschlussBasis + naechster + 1 };
        naechster = (naechster + 2) % 2000;
        const fristMs = s.spec.startFristMs ?? startFrist;
        s.fristAbbruch = uhr.nach(fristMs, () => verarbeite(s, { art: "fristAbgelaufen", lauf }));
        try {
          s.prozess = opt.starter.starte(s.spec, s.anschluss, {
            bereit: () => verarbeite(s, { art: "bereit", lauf }),
            zeile: (text) => {
              if (s.modell.lauf === lauf) schreibeLog(s, text);
            },
            beendet: (ursache) =>
              verarbeite(s, {
                art: "beendet",
                lauf,
                ursache: s.modell.lauf === lauf ? (ursacheAusLog(s.log) ?? ursache) : ursache,
              }),
          });
        } catch (error) {
          s.prozess = undefined;
          const ursache = `Start fehlgeschlagen: ${(error as Error).message}`;
          schreibeLog(s, ursache);
          // erst nach dem Wechsel auf „startet“ melden, damit die Beobachter beide Zustände sehen
          queueMicrotask(() => verarbeite(s, { art: "beendet", lauf, ursache }));
        }
        return;
      }
      case "beendeProzess": {
        const p = s.prozess;
        s.prozess = undefined;
        p?.beende();
        return;
      }
      case "beobachteDateien":
        s.beobachtungEnde = opt.waechter.beobachte(s.spec.inhalt, (pfad) => beiDatei(s, pfad));
        return;
      case "beendeBeobachtung":
        s.beobachtungEnde?.();
        s.beobachtungEnde = undefined;
        return;
    }
  }

  return {
    starte: (name) => verarbeite(stand(name), { art: "start" }),
    stoppe: (name) => verarbeite(stand(name), { art: "stopp" }),
    stoppeAlle() {
      for (const s of staende.values()) verarbeite(s, { art: "stopp" });
    },
    momentaufnahme: () => [...staende.values()].map(eintrag),
    beobachte(h) {
      hoerer.add(h);
      return () => hoerer.delete(h);
    },
    log: (name) => [...stand(name).log],
  };
}
