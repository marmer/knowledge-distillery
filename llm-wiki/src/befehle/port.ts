// ./brain port <name> <n>: weist einem Brain der Registry einen anderen Brain-Port zu (Spec #393). Vergebene,
// reservierte und ungültige Ports werden abgelehnt. Der Port ändert sich sonst nie von selbst.
import { Abbruch } from "../abbruch.ts";
import { portArgument, setzePort } from "../registry.ts";

export function port(_wurzel: string, argumente: string[]): number {
  const [name, wert, ...rest] = argumente;
  if (!name || !wert || rest.length > 0) throw new Abbruch("Aufruf: ./brain port <name> <port>");
  const neu = portArgument(wert);
  const { datei, bisher } = setzePort(name, neu);
  const vorher = bisher !== undefined ? ` (vorher ${bisher})` : "";
  console.log(
    `Registry ${datei}: Brain „${name}“ hat jetzt den Brain-Port ${neu}${vorher}. ` +
      "Lesezeichen auf den alten Port und das Portal (Container) müssen nachgezogen werden: Portal neu starten.",
  );
  return 0;
}
