// ./brain skill <name>: gibt die Anleitung samt Hilfsdateien in der Version der laufenden Engine aus.
// Läuft ohne geöffnetes Brain, weil auch Agenten ohne eingerichtetes Brain die Anleitung brauchen.
import { Abbruch } from "../abbruch.ts";
import { oeffne } from "../brain.ts";
import { katalog, skillAnleitung } from "../skills.ts";
import { legeArc42An } from "../wiki/arc42.ts";

/** Einrichtungen, die der erste Aufruf eines Skills im Brain vornimmt (wiederholbar). */
const BEIM_AUFRUF: Record<string, (wurzel: string) => void> = { "brain-arc42": legeArc42An };

export function skill(wurzel: string, argumente: string[]): number {
  const [name] = argumente;
  if (!name || argumente.length !== 1) {
    throw new Abbruch(`Aufruf: ./brain skill <name>. Bekannt: ${katalog().join(", ")}.`);
  }
  const text = skillAnleitung(name);
  // Nur in einem Brain im aktuellen Format (nicht im Engine-Klon, in einem beliebigen Ordner oder vor der Migration).
  const brain = oeffne(wurzel, "schreiben");
  if (!("grund" in brain)) BEIM_AUFRUF[name]?.(wurzel);
  else if (BEIM_AUFRUF[name] && brain.art === "migrieren") console.error(`Hinweis: ${brain.grund}`);
  process.stdout.write(text);
  return 0;
}
