// Regel: arc42-Seiten tragen ein gültiges Kapitel (Feld kapitel, 1–12) und liegen im Ordner dieses Kapitels
// unter content/arc42/; im Bereich arc42 liegen nur Seiten vom Typ arc42 (Schema, „Bereich arc42“).
import { felder } from "../../felder.ts";
import type { Befund, Regel } from "../regel.ts";
import {
  ARC42_BEREICH,
  ARC42_TYP,
  KAPITEL,
  type Kapitel,
  hatArc42,
  kapitelDerAblage,
  kapitelNummer,
  liegtImBereich,
  urteilDerSeite,
} from "../../wiki/arc42.ts";
import { type Seite, istInhaltsseite, seitentyp } from "../../wiki/seiten.ts";

export const arc42Kapitel: Regel = {
  name: "arc42-kapitel",
  pruefe({ wurzel, seiten }) {
    // Ohne Bereich arc42 gibt es nichts zu prüfen (der erste Aufruf des arc42-Skills legt ihn an).
    if (!hatArc42(wurzel)) return [];
    return seiten
      .filter(istInhaltsseite)
      .flatMap((seite) =>
        meldungen(seite).map((meldung): Befund => ({ regel: "arc42-kapitel", datei: seite.datei, meldung })),
      );
  },
};

/** Die Meldungen zu einer Seite; leer, wenn sie stimmt. */
function meldungen(seite: Seite): string[] {
  const imBereich = liegtImBereich(seite);
  if (seitentyp(seite) !== ARC42_TYP) {
    return imBereich ? [`Seiten im Bereich ${ARC42_BEREICH} haben den Typ ${ARC42_TYP}`] : [];
  }
  const nummer = kapitelNummer(seite);
  if (nummer === undefined) {
    return [`Pflichtfeld ${felder.kapitel} fehlt oder ist keine ganze Zahl von 1 bis ${KAPITEL.length}`];
  }
  const soll = KAPITEL.find((k) => k.nr === nummer)!;
  if (!imBereich) return [`Seiten vom Typ ${ARC42_TYP} gehören nach content/${ARC42_BEREICH}/${soll.ordner}/`];
  return [...urteil(seite), ...ablage(seite, nummer, soll)];
}

function urteil(seite: Seite): string[] {
  const urteil = urteilDerSeite(seite);
  return typeof urteil === "string" ? [urteil] : [];
}

function ablage(seite: Seite, nummer: number, soll: Kapitel): string[] {
  const ist = kapitelDerAblage(seite);
  if (!ist) return [`Seite liegt in keinem Kapitelordner; Kapitel ${nummer} gehört nach ${soll.ordner}/`];
  if (ist !== soll) return [`Seite liegt in ${ist.ordner}/, ${felder.kapitel} ${nummer} gehört nach ${soll.ordner}/`];
  return [];
}
