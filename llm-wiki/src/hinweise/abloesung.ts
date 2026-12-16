// Hinweise zur Ablösung: ersetzte Seite ohne Nachfolgerin, Nachfolger-Verweis ohne `deprecated`,
// Inhaltsseite, die auf eine ersetzte Seite verweist. Ersetzte Seiten selbst gelten dabei nicht als Verweisquelle.
// Alle Ablösungshinweise betrachten nur Inhaltsseiten (Spec #337); die Formprüfung `abloesung-form` gilt dagegen für jede Seite.
import type { Hinweis, Hinweissuche } from "./hinweis.ts";
import { istErsetzt, nachfolgerVon } from "../wiki/abloesung.ts";
import { type Seite, istInhaltsseite } from "../wiki/seiten.ts";
import { type Verweis, verweiseDerSeite, zielDatei } from "../wiki/verweise.ts";

/** Ersetzte Seiten mit ihrer Nachfolgerin (null ohne Nachfolgerin), plus die Befunde zu deren Kennzeichnung. */
function ersetzteSeiten(wurzel: string, inhalt: Seite[]) {
  const ersetzt = new Map<string, string | null>();
  const befunde: Hinweis[] = [];
  for (const seite of inhalt) {
    const nachfolger = nachfolgerVon(seite);
    if (istErsetzt(seite)) {
      ersetzt.set(seite.datei, nachfolger === null ? null : zielDatei(wurzel, nachfolger, seite.ordner));
      if (nachfolger === null) befunde.push(abgeloestOhneNachfolger(seite));
    } else if (nachfolger !== null) {
      befunde.push(nachfolgerOhneDeprecated(seite, nachfolger));
    }
  }
  return { ersetzt, befunde };
}

function abgeloestOhneNachfolger(seite: Seite): Hinweis {
  return {
    regel: "abgeloest-ohne-nachfolger",
    datei: seite.datei,
    meldung: "status deprecated, aber kein superseded_by. Nachfolgerin klären (setzen nur die Kuratierenden).",
  };
}

function nachfolgerOhneDeprecated(seite: Seite, nachfolger: string): Hinweis {
  return {
    regel: "nachfolger-ohne-deprecated",
    datei: seite.datei,
    meldung: `superseded_by ${nachfolger} gesetzt, aber status ist nicht deprecated. Kuratierende klären, ob die Seite ersetzt ist.`,
  };
}

/** Verweise lebender Inhaltsseiten auf ersetzte Seiten. */
function verweiseAufErsetzte(wurzel: string, inhalt: Seite[], ersetzt: Map<string, string | null>): Hinweis[] {
  const befunde: Hinweis[] = [];
  for (const seite of inhalt) {
    if (istErsetzt(seite)) continue;
    for (const verweis of verweiseDerSeite(wurzel, seite)) {
      if (verweis.art === "seite" && verweis.datei !== seite.datei && ersetzt.has(verweis.datei)) {
        befunde.push(verweisBefund(seite, verweis, ersetzt));
      }
    }
  }
  return befunde;
}

function verweisBefund(
  seite: Seite,
  verweis: Extract<Verweis, { art: "seite" }>,
  ersetzt: Map<string, string | null>,
): Hinweis {
  const nach = ersetzt.get(verweis.datei);
  const nachfolge = nach ? `; Nachfolgerin: ${nach.replace(/^content/, "")}` : " ohne Nachfolgerin";
  return {
    regel: "verweis-auf-abgeloeste",
    datei: seite.datei,
    meldung: `Verweis ${verweis.url} zeigt auf eine ersetzte Seite${nachfolge}. Verweis umstellen.`,
  };
}

export const abloesung: Hinweissuche = {
  name: "abloesung",
  finde({ wurzel, seiten }) {
    const inhalt = seiten.filter(istInhaltsseite);
    const { ersetzt, befunde } = ersetzteSeiten(wurzel, inhalt);
    return [...befunde, ...verweiseAufErsetzte(wurzel, inhalt, ersetzt)];
  },
};
