// Abgleich per Prüfsumme gegen das Quellenregister (Schema, „Externe Quellen“):
// - Zuordnung (#306): Eine Quelle, die nur als Kopie in raw/ erfasst ist, zeigt fortan auf ihr Original.
// - Doppelt: Ein Inhalt, der schon als Fassung irgendeiner Quelle vorliegt, wird nicht erneut erfasst.
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { RAW, absolut } from "../wurzel.ts";
import type { Kandidat } from "./kandidat.ts";
import { type Fassung, type Quelle, type Register, istExtern, letzteFassung, pruefsumme } from "./register.ts";

/** Quelle aus raw/ (Herkunft unbekannt), deren neueste Fassung den Inhalt `summe` hat. */
export function kopieMitInhalt(register: Register, summe: string): Quelle | undefined {
  return register.quellen.find((q) => !istExtern(q.pfad) && letzteFassung(q)?.pruefsumme === summe);
}

export type Zuordnung = {
  /** bisheriger Ort der Quelle in raw/ */
  vorher: string;
  /** entfernte lose Arbeitskopie (ihr Inhalt liegt als Fassung vor) */
  entfernt?: string;
};

/**
 * Lässt die Quelle auf ihr Original (den externen Kandidaten) zeigen; Kennung, Fassungen und Belege bleiben.
 * Die lose Kopie in raw/ entfällt, denn ihr Inhalt ist als Fassung erhalten.
 * Enthält die lose Kopie einen nicht erfassten Stand, bleibt alles, wie es ist (`abweichend`):
 * Sonst würde die Kopie beim Lesen von raw/ zu einer zweiten Quelle, oder ihr Stand ginge verloren.
 */
export function ordneZu(wurzel: string, quelle: Quelle, original: Kandidat): Zuordnung | { abweichend: string } {
  const vorher = quelle.pfad;
  const kopie = loseKopie(wurzel, vorher);
  if (kopie && !quelle.fassungen.some((f) => f.pruefsumme === pruefsumme(readFileSync(kopie))))
    return { abweichend: vorher };
  quelle.pfad = original.pfad;
  if (!kopie) return { vorher };
  unlinkSync(kopie);
  return { vorher, entfernt: vorher };
}

/** Datei der losen Kopie in raw/, falls vorhanden. */
function loseKopie(wurzel: string, pfad: string): string | undefined {
  const datei = absolut(wurzel, pfad);
  return pfad.startsWith(`${RAW}/`) && existsSync(datei) ? datei : undefined;
}

/**
 * Schon erfasste Fassung mit dem Inhalt `summe` (auch ein älterer Stand), für „doppelt“.
 * Gibt es mehrere, gewinnt die, die bei ihrer Quelle der neueste Stand ist.
 */
export function gleicheFassung(register: Register, summe: string): { quelle: Quelle; fassung: Fassung } | undefined {
  return neuesteStaendeZuerst(register).find(({ fassung }) => fassung.pruefsumme === summe);
}

/** Alle Fassungen aller Quellen; die jeweils neueste Fassung einer Quelle vor allen älteren Ständen. */
function neuesteStaendeZuerst(register: Register): { quelle: Quelle; fassung: Fassung }[] {
  const istNeueste = ({ quelle, fassung }: { quelle: Quelle; fassung: Fassung }) =>
    Number(fassung === letzteFassung(quelle));
  return register.quellen
    .flatMap((quelle) => quelle.fassungen.map((fassung) => ({ quelle, fassung })))
    .sort((a, b) => istNeueste(b) - istNeueste(a));
}
