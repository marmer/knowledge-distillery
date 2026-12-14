// Regel: excelZeilen (felder.ts) auf der Ziel-Seite ist, wenn vorhanden, eine ganze Zahl ab 2.
import type { Regel } from "../regel.ts";
import { excelZeilenFehler } from "../../wiki/excel-zeilen.ts";
import { zielSeite } from "../../wiki/ziel-stand.ts";

export const excelZeilenGueltig: Regel = {
  name: "excel-zeilen",
  pruefe({ seiten }) {
    const ziel = zielSeite(seiten);
    const meldung = ziel && excelZeilenFehler(ziel);
    return ziel && meldung ? [{ regel: "excel-zeilen", datei: ziel.datei, meldung }] : [];
  },
};
