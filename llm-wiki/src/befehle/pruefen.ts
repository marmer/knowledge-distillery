// ./brain pruefen [seiten…]: wendet alle Regeln an und gibt die Befunde als JSON-Liste aus.
// Leere Liste → Exit-Code 0, sonst 1. Mit Seitenangaben nur Befunde zu diesen Dateien.
import { REGELN } from "../pruefen/regeln/index.ts";
import { werteAus } from "../wiki/auswertung.ts";

export async function pruefen(wurzel: string, argumente: string[]): Promise<number> {
  const befunde = await werteAus(
    wurzel,
    argumente,
    REGELN.map((regel) => (wiki) => regel.pruefe(wiki)),
    "pruefen",
  );
  console.log(JSON.stringify(befunde, null, 2));
  return befunde.length === 0 ? 0 : 1;
}
