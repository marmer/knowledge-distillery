// Befehlstabelle der Engine: nur Daten, beim Import wird nichts ausgeführt (Grundlage für Tests und die Completion).
import { anlegen } from "./befehle/anlegen.ts";
import { aufbereiten } from "./befehle/aufbereiten.ts";
import { arc42Pruefragen } from "./befehle/arc42-pruefragen.ts";
import { auszug } from "./befehle/auszug.ts";
import { einrichten } from "./befehle/einrichten.ts";
import { fassungen } from "./befehle/fassungen.ts";
import { hinweise } from "./befehle/hinweise.ts";
import { kennzahlen } from "./befehle/kennzahlen.ts";
import { liste } from "./befehle/liste.ts";
import { markenKennung } from "./befehle/marken-kennung.ts";
import { markenUmbenennen } from "./befehle/marken-umbenennen.ts";
import { migrieren } from "./befehle/migrieren.ts";
import { mutation } from "./befehle/mutation.ts";
import { protokoll } from "./befehle/protokoll.ts";
import { port } from "./befehle/port.ts";
import { portal } from "./befehle/portal.ts";
import { pruefen } from "./befehle/pruefen.ts";
import { repoEinrichten } from "./befehle/repoEinrichten.ts";
import { schema } from "./befehle/schema.ts";
import { skill } from "./befehle/skill.ts";
import { stil } from "./befehle/stil.ts";
import { stubs } from "./befehle/stubs.ts";
import { suche } from "./befehle/suche.ts";
import { transkription } from "./befehle/transkription.ts";
import { typecheck } from "./befehle/typecheck.ts";
import { ui } from "./befehle/ui.ts";
import { vergleich } from "./befehle/vergleich.ts";

export type Befehl = (wurzel: string, argumente: string[]) => number | Promise<number>;

export const befehle: Record<string, Befehl> = {
  anlegen,
  einrichten,
  "arc42-pruefragen": arc42Pruefragen,
  fassungen,
  auszug,
  transkription,
  liste,
  port,
  portal,
  pruefen,
  hinweise,
  aufbereiten,
  kennzahlen,
  "marken-kennung": markenKennung,
  "marken-umbenennen": markenUmbenennen,
  migrieren,
  mutation,
  "repo-einrichten": repoEinrichten,
  protokoll,
  schema,
  skill,
  stubs,
  suche,
  vergleich,
  typecheck,
  stil,
  ui,
};

/** Befehle, die ohne geöffnetes Brain laufen (sie richten ein, legen an, migrieren, liefern Skills oder prüfen
 * die Engine selbst: typecheck und stil, denn die Wurzel des Engine-Repos ist kein Brain, ADR 0007). */
export const OHNE_BRAIN = new Set([
  "einrichten",
  "anlegen",
  "migrieren",
  "repo-einrichten",
  "skill",
  "schema",
  "ui",
  "liste",
  "port",
  "portal",
  "typecheck",
  "stil",
  "mutation",
]);
/** Befehle, die nur lesen; alle übrigen schreiben und verlangen das aktuelle Format. */
export const LESEND = new Set(["pruefen", "hinweise", "kennzahlen", "suche", "vergleich", "arc42-pruefragen"]);
