// ./brain stubs: erzeugt oder aktualisiert die Skill-Stubs im Brain; wiederholbar, ändert nichts, wenn nichts neu ist.
import { Abbruch } from "../abbruch.ts";
import { erzeugeStubs } from "../skills.ts";

export function stubs(wurzel: string, argumente: string[]): number {
  if (argumente.length > 0) throw new Abbruch("Aufruf: ./brain stubs");
  console.log(JSON.stringify(erzeugeStubs(wurzel), null, 2));
  return 0;
}
