// Hinweise zur Ablösung: ersetzte Seite ohne Nachfolgerin, Nachfolger-Verweis ohne `deprecated`,
// Inhaltsseite, die auf eine ersetzte Seite verweist. Ersetzte Seiten selbst gelten dabei nicht als Verweisquelle.
// Alle Ablösungshinweise betrachten nur Inhaltsseiten (Spec #337); die Formprüfung `abloesung-form` gilt dagegen für jede Seite.
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { istErsetzt, nachfolgerVon } from "../wiki/abloesung.ts";
import { istInhaltsseite } from "../wiki/seiten.ts";
import { verweiseDerSeite, zielDatei } from "../wiki/verweise.ts";

export const abloesung: Hinweissuche = {
  name: "abloesung",
  finde({ wurzel, seiten }) {
    const inhalt = seiten.filter(istInhaltsseite);
    const ersetzt = new Map<string, string | null>();
    const befunde: Hinweis[] = [];
    for (const seite of inhalt) {
      const nachfolger = nachfolgerVon(seite);
      if (istErsetzt(seite)) {
        ersetzt.set(seite.datei, nachfolger === null ? null : zielDatei(wurzel, nachfolger, seite.ordner));
        if (nachfolger === null)
          befunde.push({
            regel: "abgeloest-ohne-nachfolger",
            datei: seite.datei,
            meldung: "status deprecated, aber kein superseded_by. Nachfolgerin klären (setzen nur die Kuratierenden).",
          });
      } else if (nachfolger !== null) {
        befunde.push({
          regel: "nachfolger-ohne-deprecated",
          datei: seite.datei,
          meldung: `superseded_by ${nachfolger} gesetzt, aber status ist nicht deprecated. Kuratierende klären, ob die Seite ersetzt ist.`,
        });
      }
    }
    for (const seite of inhalt) {
      if (istErsetzt(seite)) continue;
      for (const verweis of verweiseDerSeite(wurzel, seite)) {
        if (verweis.art !== "seite" || verweis.datei === seite.datei || !ersetzt.has(verweis.datei)) continue;
        const nach = ersetzt.get(verweis.datei);
        befunde.push({
          regel: "verweis-auf-abgeloeste",
          datei: seite.datei,
          meldung: `Verweis ${verweis.url} zeigt auf eine ersetzte Seite${nach ? `; Nachfolgerin: ${nach.replace(/^content/, "")}` : " ohne Nachfolgerin"}. Verweis umstellen.`,
        });
      }
    }
    return befunde;
  },
};
