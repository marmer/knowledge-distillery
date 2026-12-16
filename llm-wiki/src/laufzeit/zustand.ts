// Brain-Laufzeit, Kern: die reine Zustandsmaschine des Oberflächen-Zustands (Spec #393). Zustand und Ereignis ergeben
// neuen Zustand und Aktionen; die dünne Hülle in supervisor.ts führt die Aktionen aus. Ereignisse eines Prozesses
// tragen seine Laufnummer, damit Nachzügler eines längst beendeten Laufs nichts verändern.
export type Oberflaechenzustand = "gestoppt" | "startet" | "laeuft" | "abgestuerzt";

export type Modell = { zustand: Oberflaechenzustand; ursache?: string; lauf: number };

export type Ereignis =
  | { art: "start" }
  | { art: "stopp" }
  | { art: "bereit"; lauf: number }
  | { art: "beendet"; lauf: number; ursache: string }
  | { art: "fristAbgelaufen"; lauf: number };

export type Aktion =
  | { art: "starteProzess"; lauf: number }
  | { art: "beendeProzess" }
  /** Dateiwächter an (beim Start) oder aus (beim Stopp); im Absturz bleibt er an. */
  | { art: "beobachteDateien" }
  | { art: "beendeBeobachtung" };

export type Ergebnis = { modell: Modell; aktionen: Aktion[] };

export const anfang: Modell = { zustand: "gestoppt", lauf: 0 };

const unveraendert = (modell: Modell): Ergebnis => ({ modell, aktionen: [] });

const laeuftOderStartet = (modell: Modell) => modell.zustand === "startet" || modell.zustand === "laeuft";

function start(modell: Modell): Ergebnis {
  if (laeuftOderStartet(modell)) return unveraendert(modell);
  const lauf = modell.lauf + 1;
  const aktionen: Aktion[] = [{ art: "starteProzess", lauf }];
  if (modell.zustand === "gestoppt") aktionen.unshift({ art: "beobachteDateien" });
  return { modell: { zustand: "startet", lauf }, aktionen };
}

function stopp(modell: Modell): Ergebnis {
  if (modell.zustand === "gestoppt") return unveraendert(modell);
  const beende: Aktion[] = laeuftOderStartet(modell) ? [{ art: "beendeProzess" }] : [];
  return {
    modell: { zustand: "gestoppt", lauf: modell.lauf },
    aktionen: [...beende, { art: "beendeBeobachtung" }],
  };
}

function bereit(modell: Modell, lauf: number): Ergebnis {
  if (lauf !== modell.lauf || modell.zustand !== "startet") return unveraendert(modell);
  return { modell: { ...modell, zustand: "laeuft" }, aktionen: [] };
}

function beendet(modell: Modell, lauf: number, ursache: string): Ergebnis {
  if (lauf !== modell.lauf || !laeuftOderStartet(modell)) return unveraendert(modell);
  return { modell: { zustand: "abgestuerzt", lauf: modell.lauf, ursache }, aktionen: [] };
}

function fristAbgelaufen(modell: Modell, lauf: number): Ergebnis {
  if (lauf !== modell.lauf || modell.zustand !== "startet") return unveraendert(modell);
  return {
    modell: { zustand: "abgestuerzt", lauf: modell.lauf, ursache: "Start nicht rechtzeitig bereit" },
    aktionen: [{ art: "beendeProzess" }],
  };
}

export function schritt(modell: Modell, ereignis: Ereignis): Ergebnis {
  switch (ereignis.art) {
    case "start":
      return start(modell);
    case "stopp":
      return stopp(modell);
    case "bereit":
      return bereit(modell, ereignis.lauf);
    case "beendet":
      return beendet(modell, ereignis.lauf, ereignis.ursache);
    case "fristAbgelaufen":
      return fristAbgelaufen(modell, ereignis.lauf);
  }
}
