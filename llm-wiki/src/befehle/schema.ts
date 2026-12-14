// ./brain schema: gibt das Schema der Engine (Konventionen für Seiten, Belege und Bereiche) aus.
// Ein Brain trägt kein Schema; Skills und AGENTS.md verweisen darauf. Läuft ohne geöffnetes Brain.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Abbruch } from "../abbruch.ts";

const SCHEMA = fileURLToPath(new URL("../../SCHEMA.md", import.meta.url));

export function schema(_wurzel: string, argumente: string[]): number {
  if (argumente.length > 0) throw new Abbruch("Aufruf: ./brain schema");
  process.stdout.write(readFileSync(SCHEMA, "utf8"));
  return 0;
}
