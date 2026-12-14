// ./brain protokoll <text…>: legt einen eigenen Protokolleintrag (protokoll/<zeit>-<kürzel>.md) an.
// Parallele Sessions schreiben so nie in dieselbe Datei; ./brain aufbereiten führt sie zu content/log.md zusammen.
import { Abbruch } from "../abbruch.ts";
import { neuerEintrag } from "../wiki/protokoll.ts";

export function protokoll(wurzel: string, argumente: string[]): number {
  const text = argumente.join(" ").trim();
  if (text === "") throw new Abbruch("Aufruf: ./brain protokoll <text des Eintrags>");
  console.log(neuerEintrag(wurzel, text));
  return 0;
}
