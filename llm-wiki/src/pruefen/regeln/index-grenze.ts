// Regel: indexGrenze (felder.ts) auf der Ziel-Seite ist, wenn vorhanden, eine ganze Zahl ab 2.
import type { Regel } from "../regel.ts";
import { indexGrenzeFehler } from "../../wiki/index-grenze.ts";
import { zielSeite } from "../../wiki/ziel-stand.ts";

export const indexGrenzeGueltig: Regel = {
  name: "index-grenze",
  pruefe({ seiten }) {
    const ziel = zielSeite(seiten);
    const meldung = ziel && indexGrenzeFehler(ziel);
    return ziel && meldung ? [{ regel: "index-grenze", datei: ziel.datei, meldung }] : [];
  },
};
