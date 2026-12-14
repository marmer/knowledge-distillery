// ./brain arc42-pruefragen [<kapitel>]: Zweck, Standardform, Prüffragen und empfohlene Darstellung je
// arc42-Kapitel (JSON), mit den Ergänzungen oder Überschreibungen der Ziel-Seite.
import { Abbruch } from "../abbruch.ts";
import { KAPITEL } from "../wiki/arc42.ts";
import { leitfaden } from "../wiki/arc42-leitfaden/index.ts";
import { ladeSeiten } from "../wiki/seiten.ts";

export function arc42Pruefragen(wurzel: string, argumente: string[]): number {
  if (argumente.length > 1) throw new Abbruch(`Unbekannte Argumente: ${argumente.slice(1).join(" ")}`);
  const alle = leitfaden(ladeSeiten(wurzel));
  let ausgabe = alle;
  if (argumente[0] !== undefined) {
    const nr = /^\d+$/.test(argumente[0]) ? Number(argumente[0]) : 0;
    if (!KAPITEL.some((k) => k.nr === nr)) {
      throw new Abbruch(`Kapitel „${argumente[0]}“ gibt es nicht (1–${KAPITEL.length}).`);
    }
    ausgabe = alle.filter((e) => e.kapitel === nr);
  }
  console.log(JSON.stringify(ausgabe, null, 2));
  return 0;
}
