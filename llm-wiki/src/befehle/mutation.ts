// ./brain mutation (ADR 0011, Ticket #45): Mutation Testing mit Stryker, nur meldend. Mutiert wird die Positivliste
// aus llm-wiki/test-stryker-mapping.json: alle (--wochen), die seit einer Basis geänderten (--geaendert <basis>) oder
// die genannten Dateien (<datei>…, relativ zu llm-wiki/). Ergebnis: .brain/mutation/bericht.html, mutation.json und
// zusammenfassung.md (überlebende Mutanten; im Wochenlauf tote Einträge). Der Befehl endet mit 0, sobald Stryker
// gelaufen ist, auch bei überlebenden Mutanten; ein Fehler im Lauf selbst (z. B. rote Tests) bricht ab.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { type Zuordnung } from "../mutation/zuordnung.ts";
import { type Bericht, zusammenfassung } from "../mutation/zusammenfassung.ts";

/** Unterbau (llm-wiki/) und Repo-Wurzel, zu der er gehört (dort liegt der Ordner .brain/ für die Ausgabe). */
const UNTERBAU = resolve(import.meta.dirname, "../..");
const QUELLE = resolve(UNTERBAU, "..");
const AUSGABE = join(QUELLE, ".brain", "mutation");
const AUFRUF = "Aufruf: ./brain mutation (--wochen | --geaendert <basis-sha> | <datei>…) [--inkrementell]";

export type Auswahl = { quellen: string[]; wochen: boolean; inkrementell: boolean };

/** Geänderte .ts-Dateien seit der Basis, relativ zu llm-wiki/. */
function geaenderte(basis: string): string[] {
  const r = spawnSync("git", ["-C", QUELLE, "diff", "--name-only", "--diff-filter=ACMR", `${basis}...HEAD`], {
    encoding: "utf8",
  });
  if (r.status !== 0) throw new Abbruch(`git diff ${basis}...HEAD ist fehlgeschlagen: ${r.stderr.trim()}`);
  return r.stdout
    .split("\n")
    .filter((p) => p.startsWith("llm-wiki/"))
    .map((p) => p.slice("llm-wiki/".length));
}

function wochenAuswahl(rest: string[], z: Zuordnung, inkrementell: boolean): Auswahl {
  if (rest.length !== 1) throw new Abbruch(AUFRUF);
  return { quellen: Object.keys(z.zuordnung), wochen: true, inkrementell };
}

function geaendertAuswahl(rest: string[], z: Zuordnung, inkrementell: boolean): Auswahl {
  if (rest.length !== 2) throw new Abbruch(AUFRUF);
  const quellen = geaenderte(rest[1]).filter((p) => Object.hasOwn(z.zuordnung, p));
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
export function auswahlAus(argumente: string[], z: Zuordnung): Auswahl {
  const inkrementell = argumente.includes("--inkrementell");
  const rest = argumente.filter((a) => a !== "--inkrementell");
  if (rest.includes("--wochen")) return wochenAuswahl(rest, z, inkrementell);
  if (rest[0] === "--geaendert") return geaendertAuswahl(rest, z, inkrementell);
  return dateiAuswahl(rest, z, inkrementell);
}

/** Stryker starten: im Werkzeug-Image liegt es als Abhängigkeit des Unterbaus, seine Datei findet die Paketauflösung. */
function stryker(auswahl: Auswahl): number {
  const paket = createRequire(join(UNTERBAU, "package.json")).resolve("@stryker-mutator/core/package.json");
  const args = [join(dirname(paket), "bin", "stryker.js"), "run", "llm-wiki/stryker.config.mjs"];
  if (!auswahl.wochen) args.push("--mutate", auswahl.quellen.map((q) => `llm-wiki/${q}`).join(","));
  if (auswahl.inkrementell) args.push("--incremental");
  const lauf = spawnSync(process.execPath, args, {
    cwd: QUELLE,
    stdio: "inherit",
    env: {
      ...process.env,
      BRAIN_MUTATION_ORIGINAL: UNTERBAU,
      BRAIN_MUTATION_QUELLEN: auswahl.quellen.join(","),
    },
  });
  return lauf.status ?? 1;
}

export function mutation(_wurzel: string, argumente: string[]): number {
  const z = JSON.parse(readFileSync(join(UNTERBAU, "test-stryker-mapping.json"), "utf8")) as Zuordnung;
  const auswahl = auswahlAus(argumente, z);
  rmSync(join(AUSGABE, "zusammenfassung.md"), { force: true });
  if (auswahl.quellen.length === 0) {
    console.log("Keine geänderten Dateien der Positivliste; nichts zu mutieren.");
    return 0;
  }
  mkdirSync(AUSGABE, { recursive: true });
  const status = stryker(auswahl);
  if (status !== 0) return status;

  const bericht = JSON.parse(readFileSync(join(AUSGABE, "mutation.json"), "utf8")) as Bericht;
  const md = zusammenfassung(bericht, z, { wochen: auswahl.wochen });
  writeFileSync(join(AUSGABE, "zusammenfassung.md"), `${md}\n`);
  console.log(md);
  return 0;
}
