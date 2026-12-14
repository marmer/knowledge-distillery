// Hinweis: Eine Seite ist verwaist, wenn keine andere Inhaltsseite auf sie verweist.
// Indizes und Log (reserviert), Prüfkorb und Retro-Seiten zählen nicht als Verweisquelle:
// Sie verweisen ohnehin auf alles bzw. sind Rückschau. Ziel, Prüfkorb, Retro- und Antwortseiten (abgeleitet, über ihren Index erreichbar) sind nie verwaist.
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { SEITENTYP, istInhaltsseite, seitentyp as typ } from "../wiki/seiten.ts";
import { verweiseDerSeite } from "../wiki/verweise.ts";

const KEINE_QUELLE = new Set<string>([SEITENTYP.pruefkorb, SEITENTYP.retro]);
const NIE_VERWAIST = new Set<string>([SEITENTYP.ziel, SEITENTYP.pruefkorb, SEITENTYP.retro, SEITENTYP.antwort]);

export const verwaist: Hinweissuche = {
  name: "verwaist",
  finde({ wurzel, seiten }) {
    const inhalt = seiten.filter(istInhaltsseite);
    const erreicht = new Set<string>();
    for (const seite of inhalt.filter((s) => !KEINE_QUELLE.has(typ(s)))) {
      for (const v of verweiseDerSeite(wurzel, seite)) {
        if (v.art === "seite" && v.datei !== seite.datei) erreicht.add(v.datei);
      }
    }
    return inhalt
      .filter((s) => !NIE_VERWAIST.has(typ(s)) && !erreicht.has(s.datei))
      .map(
        (s): Hinweis => ({
          regel: "verwaist",
          datei: s.datei,
          meldung:
            "Keine andere Inhaltsseite verweist hierher (nur über den Index erreichbar). Verweis von einer passenden Seite setzen.",
        }),
      );
  },
};
