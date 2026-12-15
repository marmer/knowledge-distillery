// ./brain anlegen <zielpfad> [--engine-quelle <url>]: legt ein neues Brain im aktuellen Format an (ADR 0007).
// Das Brain kommt allein aus dem Layout des Formats (format.ts): Konfiguration, Gerüst ohne arc42, Skill-Stubs,
// Launcher und Vorlage-AGENTS.md. Es wird kein Engine-Code kopiert; der Bereich arc42 entsteht erst beim ersten
// Aufruf des arc42-Skills.
import { existsSync, mkdirSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { KONFIGURATION } from "../brain.ts";
import { aktuellesLayout } from "../format.ts";
import { portArgument, registriere } from "../registry.ts";
import { istLeeresRepo, richteRepoEin } from "../startrepo.ts";
import { ENGINE } from "../wurzel.ts";

const AUFRUF = "Aufruf: ./brain anlegen <zielpfad> [--engine-quelle <git-url>] [--name <name>] [--port <port>]";

export function anlegen(_wurzel: string, argumente: string[]): number {
  const [zielArg, ...optionen] = argumente;
  const werte: Record<string, string> = {};
  for (let i = 0; i < optionen.length; i += 2) {
    const option = optionen[i] as string;
    const wert = optionen[i + 1];
    if (
      !zielArg ||
      (option !== "--engine-quelle" && option !== "--name" && option !== "--port") ||
      !wert ||
      option in werte
    ) {
      throw new Abbruch(AUFRUF);
    }
    werte[option] = wert;
  }
  if (!zielArg) throw new Abbruch(AUFRUF);
  const quelle = werte["--engine-quelle"];
  const ziel = resolve(zielArg);
  pruefeZiel(ziel);
  // Name und Registry vorab prüfen: bei belegtem Namen oder kaputter Registry wird nichts angelegt.
  const portWunsch = werte["--port"] === undefined ? undefined : portArgument(werte["--port"]);
  registriere(ziel, werte["--name"], true, undefined, portWunsch);

  const soll = aktuellesLayout();
  const dateien = { ...soll.dateien };
  if (quelle) {
    const konfig = JSON.parse(dateien[KONFIGURATION] as string) as Record<string, unknown>;
    dateien[KONFIGURATION] = `${JSON.stringify({ ...konfig, "engine-quelle": quelle }, null, 2)}\n`;
  }

  mkdirSync(ziel, { recursive: true });
  for (const ordner of soll.ordner) mkdirSync(join(ziel, ordner), { recursive: true });
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ziel, pfad)), { recursive: true });
    writeFileSync(join(ziel, pfad), inhalt, { mode: soll.ausfuehrbar.includes(pfad) ? 0o755 : 0o644 });
  }

  for (const [pfad, linkziel] of Object.entries(soll.links)) {
    mkdirSync(dirname(join(ziel, pfad)), { recursive: true });
    symlinkSync(linkziel, join(ziel, pfad));
  }

  const gitErgebnis = richteRepoEin(ziel);
  const registry = registriere(ziel, werte["--name"], false, undefined, portWunsch);
  if (registry.portHinweis) console.error(registry.portHinweis);

  console.log(
    JSON.stringify(
      {
        ziel,
        git: gitErgebnis,
        registry,
        dateien: [...Object.keys(dateien), ...Object.keys(soll.links)].sort((a, b) => a.localeCompare(b)),
        ordner: soll.ordner,
        einrichten: `cd ${ziel} && ./brain einrichten --engine ${ENGINE}`,
        naechsterSchritt: gitErgebnis.vorhanden ? "brain-ziel" : "git-einrichten",
      },
      null,
      2,
    ),
  );
  return 0;
}

function pruefeZiel(ziel: string): void {
  const imEngineKlon = relative(ENGINE, ziel);
  if (imEngineKlon === "" || !imEngineKlon.startsWith("..")) {
    throw new Abbruch(`Zielpfad ${ziel} liegt in der Engine ${ENGINE}. Bitte einen Ort außerhalb wählen.`);
  }
  if (!existsSync(ziel)) return;
  if (!statSync(ziel).isDirectory()) throw new Abbruch(`Zielpfad ${ziel} ist kein Ordner.`);
  const vorhanden = readdirSync(ziel).sort();
  // Nur ein leeres Git-Verzeichnis (frisch geklonter leerer Remote) gilt als leer genug.
  if (vorhanden.length === 1 && vorhanden[0] === ".git" && istLeeresRepo(ziel)) return;
  if (vorhanden.length > 0) {
    const beispiele = vorhanden.slice(0, 5).join(", ");
    throw new Abbruch(
      `Zielpfad ${ziel} ist nicht leer (${vorhanden.length} Einträge: ${beispiele}${vorhanden.length > 5 ? ", …" : ""}). ` +
        "Ein neues Brain wird nur in einem leeren oder neuen Ordner angelegt.",
    );
  }
}
