// ./brain vergleich <quelle> | <alte-fassung> <neue-fassung>: Unterschied zwischen den Auszügen
// zweier Fassungen einer Quelle (Stellen hinzugefügt, entfernt, geändert) als JSON.
// Ohne Fassungen vergleicht es die beiden neuesten Fassungen der Quelle.
// Dünner Adapter (Spec #202, Ticket #209): Auswahl treffen, Fachlogik aus auszug/vergleich.ts, JSON ausgeben.
import { Abbruch } from "../abbruch.ts";
import { vergleicheFassungen } from "../auszug/vergleich.ts";
import { type Fassung, type Quelle, type Register, fassungZuDatei, ladeRegister } from "../quellen/register.ts";

export async function vergleich(wurzel: string, argumente: string[]): Promise<number> {
  const register = ladeRegister(wurzel);
  const { quelle, alt, neu } = waehle(register, argumente);
  const ergebnis = await vergleicheFassungen(wurzel, register, quelle, alt, neu);
  console.log(JSON.stringify(ergebnis, null, 2));
  return 0;
}

function waehle(register: Register, argumente: string[]): { quelle: Quelle; alt: Fassung; neu: Fassung } {
  if (argumente.length === 1) {
    const quelle = register.quellen.find((q) => q.id === argumente[0]);
    if (!quelle) throw new Abbruch(`Unbekannte Quelle: ${argumente[0]}. Zuerst ./brain fassungen aufrufen.`);
    if (quelle.fassungen.length < 2)
      throw new Abbruch(`Quelle ${quelle.id} hat nur eine Fassung; nichts zu vergleichen.`);
    return { quelle, alt: quelle.fassungen.at(-2)!, neu: quelle.fassungen.at(-1)! };
  }
  if (argumente.length === 2) {
    // Eine Fassungs-Datei gehört genau einer Quelle (raw/fassungen/<id>/…): beide Treffer müssen dieselbe Quelle sein.
    const altGefunden = fassungZuDatei(register, argumente[0]);
    const neuGefunden = fassungZuDatei(register, argumente[1]);
    if (altGefunden && neuGefunden && altGefunden.quelle === neuGefunden.quelle) {
      return { quelle: altGefunden.quelle, alt: altGefunden.fassung, neu: neuGefunden.fassung };
    }
    throw new Abbruch(`Keine Quelle mit beiden Fassungen: ${argumente.join(" ")}`);
  }
  throw new Abbruch("Aufruf: ./brain vergleich <quelle> | <alte-fassung> <neue-fassung>");
}
