// ./brain mutation (ADR 0011, Ticket #45): Mutation Testing mit Stryker, nur meldend. Mutiert wird die Positivliste
// aus llm-wiki/test-stryker-mapping.json: alle (--wochen), die in einer Liste genannten (--aus <datei>, Zeilen wie
// git diff --name-only; andere Zeilen zählen nicht) oder die genannten Dateien (<datei>…, relativ zu llm-wiki/).
// Ergebnis: .brain/mutation/bericht.html, mutation.json und zusammenfassung.md (überlebende Mutanten; im Wochenlauf
// tote Einträge). Der Befehl endet mit 0, sobald Stryker gelaufen ist, auch bei überlebenden Mutanten; ein Fehler im
// Lauf selbst (z. B. rote Tests) bricht ab.
// Für den Wochenlauf in Shards: --plan <n> schreibt die Verteilung der Positivliste (.brain/mutation/plan.json), und
// --zusammenfassen <ordner> führt die mutation.json-Berichte aller Shards zu einer Zusammenfassung zusammen; im
// Wochenlauf vergleicht er je Datei mit der Basis (llm-wiki/mutation-basis.json, Sperrklinke, ADR 0011 Nachtrag #120:
// nur Warnung) und schreibt basis.json für die nächste Basis.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { type Zuordnung } from "../mutation/zuordnung.ts";
import { type Laufzeit, parseLaufzeiten } from "../mutation/laufzeit.ts";
import { planeShards } from "../mutation/shards.ts";
import { gewichtFuer, gewichteAus, gewichteDatei, parseGewichte } from "../mutation/gewichte.ts";
import { type Bericht, messungen, zusammenfassung, zusammenfuehren } from "../mutation/zusammenfassung.ts";
import { type Basis, type Befund, basisDatei, parseBasis, sperrklinke, warnZeilen } from "../mutation/sperrklinke.ts";

/** Unterbau (llm-wiki/) und Repo-Wurzel, zu der er gehört (dort liegt der Ordner .brain/ für die Ausgabe). */
const UNTERBAU = resolve(import.meta.dirname, "../..");
const QUELLE = resolve(UNTERBAU, "..");
const AUFRUF = "Aufruf: ./brain mutation (--wochen | --aus <datei> | <datei>…) [--inkrementell [--voll]]";
const LLM_WIKI = "llm-wiki/";

/**
 * Die Auswahl eines Laufs. `inkrementell`: Stryker liest den Zwischenstand und schreibt ihn zurück. `voll` (nur mit
 * inkrementell): alle Mutanten neu, der Zwischenstand wird ersetzt (Stryker --force, Ticket #168).
 */
export type Auswahl = { quellen: string[]; wochen: boolean; inkrementell: boolean; voll?: boolean };

/** Der Plan für den Wochenlauf (siehe planAus). */
export type Plan = { matrix: { nr: number; dateien: string[] }[] };

/** Was der Befehl von außen braucht; im Betrieb Stryker und das Ausgabe-Verzeichnis, in Tests Ersatzteile. */
export type Umgebung = {
  ausgabe: string;
  starten: (auswahl: Auswahl) => number;
  lesen: (pfad: string) => string;
  /** Basis-Datei der Sperrklinke; fehlt sie (Tests), gibt es keinen Vergleich. */
  basis?: string;
  /** Gewichte für die Shard-Verteilung (llm-wiki/mutation-gewichte.json, Ticket #169); Standard im Betrieb. */
  gewichte?: string;
};

function wochenAuswahl(rest: string[], z: Zuordnung, inkrementell: boolean): Auswahl {
  if (rest.length !== 1) throw new Abbruch(AUFRUF);
  return { quellen: Object.keys(z.zuordnung), wochen: true, inkrementell };
}

/** Pfade aus einer Liste im Format von git diff (relativ zur Repo-Wurzel); nur llm-wiki/-Pfade der Positivliste zählen. */
function auslistAuswahl(rest: string[], z: Zuordnung, inkrementell: boolean, lesen: Umgebung["lesen"]): Auswahl {
  if (rest.length !== 2) throw new Abbruch(AUFRUF);
  let inhalt: string;
  try {
    inhalt = lesen(rest[1]);
  } catch {
    throw new Abbruch(`Liste nicht lesbar: ${rest[1]}\n${AUFRUF}`);
  }
  const quellen = inhalt
    .split("\n")
    .filter((zeile) => zeile.startsWith(LLM_WIKI))
    .map((zeile) => zeile.slice(LLM_WIKI.length))
    .filter((pfad) => Object.hasOwn(z.zuordnung, pfad));
  return { quellen, wochen: false, inkrementell };
}

function dateiAuswahl(rest: string[], z: Zuordnung, inkrementell: boolean): Auswahl {
  if (rest.length === 0) throw new Abbruch(AUFRUF);
  const unbekannt = rest.find((p) => !Object.hasOwn(z.zuordnung, p));
  if (unbekannt !== undefined) {
    throw new Abbruch(`Nicht in der Positivliste (test-stryker-mapping.json): ${unbekannt}\n${AUFRUF}`);
  }
  return { quellen: rest, wochen: false, inkrementell };
}

/** Die Auswahl aus den Argumenten; jede genannte Datei muss in der Positivliste stehen. */
export function auswahlAus(argumente: string[], z: Zuordnung, lesen: Umgebung["lesen"]): Auswahl {
  const inkrementell = argumente.includes("--inkrementell");
  const voll = argumente.includes("--voll");
  if (voll && !inkrementell) throw new Abbruch(`--voll gilt nur zusammen mit --inkrementell.\n${AUFRUF}`);
  const rest = argumente.filter((a) => a !== "--inkrementell" && a !== "--voll");
  const auswahl = wahl(rest, z, inkrementell, lesen);
  return voll ? { ...auswahl, voll: true } : auswahl;
}

function wahl(rest: string[], z: Zuordnung, inkrementell: boolean, lesen: Umgebung["lesen"]): Auswahl {
  if (rest.includes("--wochen")) return wochenAuswahl(rest, z, inkrementell);
  if (rest[0] === "--aus") return auslistAuswahl(rest, z, inkrementell, lesen);
  return dateiAuswahl(rest, z, inkrementell);
}

/** Stryker starten: im Werkzeug-Image liegt es als Abhängigkeit des Unterbaus, seine Datei findet die Paketauflösung. */
export function startStryker(auswahl: Auswahl, lauf: typeof spawnSync = spawnSync): number {
  const paket = createRequire(join(UNTERBAU, "package.json")).resolve("@stryker-mutator/core/package.json");
  const args = [join(dirname(paket), "bin", "stryker.js"), "run", "llm-wiki/stryker.config.mjs"];
  if (!auswahl.wochen) args.push("--mutate", auswahl.quellen.map((q) => `${LLM_WIKI}${q}`).join(","));
  if (auswahl.inkrementell) args.push("--incremental");
  if (auswahl.voll) args.push("--force");
  const ergebnis = lauf(process.execPath, args, {
    cwd: QUELLE,
    stdio: "inherit",
    env: {
      ...process.env,
      BRAIN_MUTATION_ORIGINAL: UNTERBAU,
      BRAIN_MUTATION_QUELLEN: auswahl.quellen.join(","),
    },
  });
  return ergebnis.status ?? 1;
}

/** Der Lauf für eine Auswahl: Stryker starten, dann die Zusammenfassung aus dem Bericht schreiben. */
export function ausfuehren(auswahl: Auswahl, z: Zuordnung, umgebung: Umgebung): number {
  rmSync(join(umgebung.ausgabe, "zusammenfassung.md"), { force: true });
  if (auswahl.quellen.length === 0) {
    console.log("Keine geänderten Dateien der Positivliste; nichts zu mutieren.");
    return 0;
  }
  mkdirSync(umgebung.ausgabe, { recursive: true });
  const status = umgebung.starten(auswahl);
  if (status !== 0) return status;

  // Stryker übernimmt im Zwischenstand auch Mutanten anderer Dateien (aus dem Cache). Der Bericht dieses Laufs
  // zählt nur die Dateien seiner Auswahl; sonst würden Shards oder Teillaufe dieselbe Datei doppelt zählen.
  const roh = JSON.parse(umgebung.lesen(join(umgebung.ausgabe, "mutation.json"))) as Bericht;
  const erlaubt = new Set(auswahl.quellen.map((q) => `${LLM_WIKI}${q}`));
  const bericht: Bericht = {
    files: Object.fromEntries(Object.entries(roh.files).filter(([datei]) => erlaubt.has(datei))),
  };
  writeFileSync(join(umgebung.ausgabe, "mutation.json"), JSON.stringify(bericht));
  const md = zusammenfassung(bericht, z, { wochen: auswahl.wochen });
  writeFileSync(join(umgebung.ausgabe, "zusammenfassung.md"), `${md}\n`);
  console.log(md);
  return 0;
}

const STANDARD: Umgebung = {
  ausgabe: join(QUELLE, ".brain", "mutation"),
  starten: startStryker,
  lesen: (pfad) => readFileSync(pfad, "utf8"),
  basis: join(UNTERBAU, "mutation-basis.json"),
  gewichte: join(UNTERBAU, "mutation-gewichte.json"),
};

export function mutation(_wurzel: string, argumente: string[], umgebung: Umgebung = STANDARD): number {
  const z = JSON.parse(umgebung.lesen(join(UNTERBAU, "test-stryker-mapping.json"))) as Zuordnung;
  if (argumente[0] === "--plan") return planen(Number(argumente[1]), z, umgebung);
  if (argumente[0] === "--plan-dateien" && argumente.length === 2) return planenDateien(argumente[1], z, umgebung);
  if (argumente[0] === "--zusammenfassen" && argumente.length >= 2 && argumente.slice(2).every(istZusammenfassenFlag))
    return zusammenfassenOrdner(argumente[1], argumente.slice(2), z, umgebung);
  return ausfuehren(auswahlAus(argumente, z, umgebung.lesen), z, umgebung);
}

const ZUSAMMENFASSEN_FLAGS = ["--gezielt", "--inkrementell"];
const istZusammenfassenFlag = (flag: string): boolean => ZUSAMMENFASSEN_FLAGS.includes(flag);

/**
 * Der Plan für den Wochenlauf: die Positivliste auf höchstens `anzahl` Shards verteilt, je Shard die Dateien.
 * `gewicht` liefert je Datei (relativ zu llm-wiki/) die Last für die Verteilung (Laufzeit, Ticket #169).
 */
export function planAus(z: Zuordnung, anzahl: number, gewicht: (pfad: string) => number): Plan {
  const quellen = Object.keys(z.zuordnung).map((datei) => ({ datei, gewicht: gewicht(datei) }));
  const shards = planeShards(quellen, anzahl);
  return { matrix: shards.map((dateien, i) => ({ nr: i + 1, dateien: dateien.map((d) => `${LLM_WIKI}${d}`) })) };
}

/**
 * Der Plan für einen gezielten Lauf (Eingabe der Handauslösung): je genannter Datei ein Matrix-Eintrag. Trennung
 * kommagetrennt oder zeilenweise, Leerraum am Rand zählt nicht; jede Datei muss in der Positivliste stehen.
 */
export function planAusDateien(z: Zuordnung, eingabe: string): Plan {
  const dateien = [
    ...new Set(
      eingabe
        .split(/[,\n]/)
        .map((d) => d.trim())
        .filter((d) => d !== ""),
    ),
  ];
  if (dateien.length === 0) throw new Abbruch(`Keine Datei genannt.\n${AUFRUF}`);
  const unbekannt = dateien.find((d) => !Object.hasOwn(z.zuordnung, d));
  if (unbekannt !== undefined) {
    throw new Abbruch(`Nicht in der Positivliste (test-stryker-mapping.json): ${unbekannt}\n${AUFRUF}`);
  }
  return { matrix: dateien.map((datei, i) => ({ nr: i + 1, dateien: [`${LLM_WIKI}${datei}`] })) };
}

/**
 * Die Zusammenfassung über alle Shards. Im Wochenlauf (wochen) mit toten Einträgen; im gezielten Lauf nur die
 * gemessenen Dateien, weil die übrige Positivliste dort nicht gemessen wurde.
 */
export function zusammenfassenAus(
  berichte: Bericht[],
  z: Zuordnung,
  optionen?: { wochen?: boolean; basis?: Basis | null; laufzeiten?: Laufzeit[] },
): string {
  if (berichte.length === 0) throw new Abbruch("Kein Bericht (mutation.json) der Shards gefunden.");
  return zusammenfassung(zusammenfuehren(berichte), z, {
    wochen: optionen?.wochen ?? true,
    befunde: befundeAus(berichte, optionen?.basis),
    laufzeiten: optionen?.laufzeiten,
  });
}

/** Die Basis aus der Umgebung: undefined ohne Vergleich, null ohne Datei, sonst die Messungen. */
function basisLesen(umgebung: Umgebung): Basis | null | undefined {
  if (umgebung.basis === undefined) return undefined;
  let text: string;
  try {
    text = umgebung.lesen(umgebung.basis);
  } catch {
    return null;
  }
  return parseBasis(text);
}

/**
 * Die Befunde der Sperrklinke: undefined ohne Vergleich (keine Basis angegeben), null ohne Basis-Datei, sonst die
 * Dateien, deren Score unter der Basis liegt.
 */
export function befundeAus(berichte: Bericht[], basis: Basis | null | undefined): Befund[] | null | undefined {
  if (basis === undefined || basis === null) return basis;
  return sperrklinke(basis, messungen(zusammenfuehren(berichte)));
}

function schreibePlan(plan: Plan, umgebung: Umgebung): number {
  mkdirSync(umgebung.ausgabe, { recursive: true });
  writeFileSync(join(umgebung.ausgabe, "plan.json"), `${JSON.stringify(plan, null, 2)}\n`);
  console.log(JSON.stringify(plan));
  return 0;
}

/** Die Verteilung nach gemessener Laufzeit (Ticket #169); ohne Gewichte-Datei gibt es keinen Plan. */
function planen(anzahl: number, z: Zuordnung, umgebung: Umgebung): number {
  if (!Number.isInteger(anzahl) || anzahl < 1) throw new Abbruch(AUFRUF);
  const pfad = umgebung.gewichte ?? join(UNTERBAU, "mutation-gewichte.json");
  let text: string;
  try {
    text = umgebung.lesen(pfad);
  } catch {
    throw new Abbruch(`Gewichte nicht lesbar: ${pfad}\n${AUFRUF}`);
  }
  const gewichte = parseGewichte(text);
  return schreibePlan(
    planAus(z, anzahl, (datei) => gewichtFuer(gewichte, datei)),
    umgebung,
  );
}

function planenDateien(datei: string, z: Zuordnung, umgebung: Umgebung): number {
  let eingabe: string;
  try {
    eingabe = umgebung.lesen(datei);
  } catch {
    throw new Abbruch(`Dateiliste nicht lesbar: ${datei}\n${AUFRUF}`);
  }
  return schreibePlan(planAusDateien(z, eingabe), umgebung);
}

/** Alle Dateien `name` unter dem Ordner, als Inhalt gelesen. */
function dateienNamens(ordner: string, name: string): string[] {
  return readdirSync(ordner, { recursive: true })
    .map(String)
    .filter((pfad) => basename(pfad) === name)
    .map((pfad) => readFileSync(join(ordner, pfad), "utf8"));
}

function zusammenfassenOrdner(ordner: string, flags: string[], z: Zuordnung, umgebung: Umgebung): number {
  const gezielt = flags.includes("--gezielt");
  // Ein Lauf mit Zwischenstand (--inkrementell) ist keine Basis: Nur ein voller Lauf schreibt basis.json.
  const inkrementell = flags.includes("--inkrementell");
  const berichte = dateienNamens(ordner, "mutation.json").map((text) => JSON.parse(text) as Bericht);
  const laufzeiten = dateienNamens(ordner, "laufzeit.tsv").flatMap((text) => parseLaufzeiten(text));
  const basis = basisLesen(umgebung);
  const md = zusammenfassenAus(berichte, z, { wochen: !gezielt, basis, laufzeiten });
  mkdirSync(umgebung.ausgabe, { recursive: true });
  writeFileSync(join(umgebung.ausgabe, "zusammenfassung.md"), `${md}\n`);
  // Die Basis für die nächste Sperrklinke kommt nur aus dem vollen Wochenlauf, nie aus einem gezielten oder
  // inkrementellen Lauf.
  if (!gezielt && !inkrementell) {
    writeFileSync(join(umgebung.ausgabe, "basis.json"), basisDatei(messungen(zusammenfuehren(berichte))));
    // Die Gewichte kommen aus den Laufzeiten des vollen Laufs; ohne Laufzeiten (alte Artefakte) gäbe es nur den
    // Standardwert für alle Dateien, dann schreibt der Befehl keine Datei.
    if (laufzeiten.length > 0) {
      writeFileSync(join(umgebung.ausgabe, "gewichte.json"), gewichteDatei(gewichteAus(laufzeiten)));
    }
  }
  for (const zeile of warnZeilen(befundeAus(berichte, basis) ?? [])) console.log(zeile);
  console.log(md);
  return 0;
}
