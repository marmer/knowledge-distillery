// ./brain marken-kennung <art>: nächste freie Kennung für eine Marke (W-<nr> für widerspruch,
// U-<nr> für unbelegt). Die Nummer wird im Markenregister (raw/markenregister.json) festgehalten
// und nie wieder vergeben, auch nicht nach dem Auflösen der Marke.
import { Abbruch } from "../abbruch.ts";
import { type Art, ARTEN, naechsteKennung } from "../wiki/pruefkorb.ts";

export function markenKennung(wurzel: string, argumente: string[]): number {
  if (argumente.length !== 1 || !Object.hasOwn(ARTEN, argumente[0])) {
    throw new Abbruch(`Aufruf: ./brain marken-kennung <${Object.keys(ARTEN).join("|")}>`);
  }
  console.log(naechsteKennung(wurzel, argumente[0] as Art));
  return 0;
}
