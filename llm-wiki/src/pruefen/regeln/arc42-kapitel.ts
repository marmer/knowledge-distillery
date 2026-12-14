// Regel: arc42-Seiten tragen ein gültiges Kapitel (Feld kapitel, 1–12) und liegen im Ordner dieses Kapitels
// unter content/arc42/; im Bereich arc42 liegen nur Seiten vom Typ arc42 (Schema, „Bereich arc42“).
import { felder } from "../../felder.ts";
import type { Befund, Regel } from "../regel.ts";
import {
  ARC42_BEREICH,
  ARC42_TYP,
  KAPITEL,
  hatArc42,
  kapitelDerAblage,
  kapitelNummer,
  liegtImBereich,
  urteilDerSeite,
} from "../../wiki/arc42.ts";
import { istInhaltsseite, seitentyp } from "../../wiki/seiten.ts";

export const arc42Kapitel: Regel = {
  name: "arc42-kapitel",
  pruefe({ wurzel, seiten }) {
    // Ohne Bereich arc42 gibt es nichts zu prüfen (der erste Aufruf des arc42-Skills legt ihn an).
    if (!hatArc42(wurzel)) return [];
    const befunde: Befund[] = [];
    for (const seite of seiten.filter(istInhaltsseite)) {
      const melde = (meldung: string) => befunde.push({ regel: "arc42-kapitel", datei: seite.datei, meldung });
      const istArc42 = seitentyp(seite) === ARC42_TYP;
      const imBereich = liegtImBereich(seite);
      if (!istArc42) {
        if (imBereich) melde(`Seiten im Bereich ${ARC42_BEREICH} haben den Typ ${ARC42_TYP}`);
        continue;
      }
      const nummer = kapitelNummer(seite);
      if (nummer === undefined) {
        melde(`Pflichtfeld ${felder.kapitel} fehlt oder ist keine ganze Zahl von 1 bis ${KAPITEL.length}`);
        continue;
      }
      const soll = KAPITEL.find((k) => k.nr === nummer)!;
      if (!imBereich) {
        melde(`Seiten vom Typ ${ARC42_TYP} gehören nach content/${ARC42_BEREICH}/${soll.ordner}/`);
        continue;
      }
      const urteil = urteilDerSeite(seite);
      if (typeof urteil === "string") melde(urteil);
      const ist = kapitelDerAblage(seite);
      if (!ist) melde(`Seite liegt in keinem Kapitelordner; Kapitel ${nummer} gehört nach ${soll.ordner}/`);
      else if (ist !== soll) {
        melde(`Seite liegt in ${ist.ordner}/, ${felder.kapitel} ${nummer} gehört nach ${soll.ordner}/`);
      }
    }
    return befunde;
  },
};
