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

export const anfang: Modell = { zustand: "gestoppt", lauf: 0 };

export function schritt(modell: Modell, ereignis: Ereignis): { modell: Modell; aktionen: Aktion[] } {
  const unveraendert = { modell, aktionen: [] as Aktion[] };
  switch (ereignis.art) {
    case "start": {
      if (modell.zustand === "startet" || modell.zustand === "laeuft") return unveraendert;
      const lauf = modell.lauf + 1;
      const aktionen: Aktion[] = [{ art: "starteProzess", lauf }];
      if (modell.zustand === "gestoppt") aktionen.unshift({ art: "beobachteDateien" });
      return { modell: { zustand: "startet", lauf }, aktionen };
    }
    case "stopp": {
      if (modell.zustand === "gestoppt") return unveraendert;
      const laeuft = modell.zustand === "startet" || modell.zustand === "laeuft";
      return {
        modell: { zustand: "gestoppt", lauf: modell.lauf },
        aktionen: [...(laeuft ? [{ art: "beendeProzess" } as Aktion] : []), { art: "beendeBeobachtung" }],
      };
    }
    case "bereit":
      if (ereignis.lauf !== modell.lauf || modell.zustand !== "startet") return unveraendert;
      return { modell: { ...modell, zustand: "laeuft" }, aktionen: [] };
    case "beendet":
      if (ereignis.lauf !== modell.lauf) return unveraendert;
      if (modell.zustand !== "startet" && modell.zustand !== "laeuft") return unveraendert;
      return { modell: { zustand: "abgestuerzt", lauf: modell.lauf, ursache: ereignis.ursache }, aktionen: [] };
    case "fristAbgelaufen":
      if (ereignis.lauf !== modell.lauf || modell.zustand !== "startet") return unveraendert;
      return {
        modell: { zustand: "abgestuerzt", lauf: modell.lauf, ursache: "Start nicht rechtzeitig bereit" },
        aktionen: [{ art: "beendeProzess" }],
      };
  }
}
