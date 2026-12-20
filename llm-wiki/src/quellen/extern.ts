// Externe Quellen: Dateien oder Ordner außerhalb des Repos (z. B. synchronisierte Ordner).
// Sie stehen nur lokal in .local/externe-quellen.txt (gitignored), eine Zeile je Eintrag:
//   <name> [variante-von:<name>] [ablage:<referenz|kopie|inhalt>] <absoluter Pfad>
// Der Name ist neutral und landet im Quellenregister; der echte Pfad nie. Externe Pfade
// werden ausschließlich gelesen (im Container zusätzlich nur lesbar eingehängt).
// Das optionale ablage:<modus> wählt den Ablage-Modus neuer Fassungen dieses Eintrags
// (Spec #195, Ticket #198); fehlt es, gilt der Standard (referenz bei extern:…).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { absolut } from "../wurzel.ts";
import { bildePakete } from "./pakete.ts";
import { type Ablage, type Register, externerOrt, istExtern, pruefsumme } from "./register.ts";

export const EXTERNE_QUELLEN = ".local/externe-quellen.txt";

export type ExterneDatei = {
  /** Ort im Quellenregister: extern:<name> (Datei) oder extern:<name>/<hash12 des relativen Pfads> (Ordner) */
  pfad: string;
  /** Name des Eintrags, Basis der Kennung */
  name: string;
  /** Echter Pfad, nur für die Ausgabe (nie ins Register) */
  original: string;
  /** Ort für die Auswahl: <name> (Datei) oder <name>/<relativer Pfad> (Datei in einem Ordner) */
  ort: string;
};

export type Eintrag = {
  name: string;
  pfad: string;
  variante?: string;
  /** Ablage-Modus neuer Fassungen dieses Eintrags (Spec #195); fehlt das Feld, gilt der Standard. */
  modus?: Ablage;
};

const VARIANTE = "variante-von:";
const ABLAGE = "ablage:";
const MODI: readonly Ablage[] = ["referenz", "kopie", "inhalt"];

const NAME = /^[a-z0-9][a-z0-9-]*$/;

export function ladeEintraege(wurzel: string): Eintrag[] {
  const datei = absolut(wurzel, EXTERNE_QUELLEN);
  if (!existsSync(datei)) return [];
  const eintraege: Eintrag[] = [];
  readFileSync(datei, "utf8")
    .split("\n")
    .forEach((zeile, i) => {
      const text = zeile.trim();
      if (text === "" || text.startsWith("#")) return;
      const eintrag = parseZeile(text, i);
      if (eintraege.some((e) => e.name === eintrag.name)) {
        throw new Abbruch(`${EXTERNE_QUELLEN}, Zeile ${i + 1}: Name „${eintrag.name}“ ist doppelt.`, 2);
      }
      eintraege.push(eintrag);
    });
  pruefeVarianten(eintraege);
  return eintraege;
}

/** Eine Zeile in einen Eintrag zerlegen: Name, optionale Leit-Tokens, absoluter Pfad. */
function parseZeile(text: string, i: number): Eintrag {
  const leer = text.search(/\s/);
  const name = leer < 0 ? text : text.slice(0, leer);
  const { rest, variante, modus } = parseLeitTokens(leer < 0 ? "" : text.slice(leer).trim(), i);
  if (!NAME.test(name) || !isAbsolute(rest)) {
    throw new Abbruch(
      `${EXTERNE_QUELLEN}, Zeile ${i + 1}: erwartet „<name> [variante-von:<name>] [ablage:<referenz|kopie|inhalt>] <absoluter Pfad>“, name aus a-z, 0-9 und „-“.`,
      2,
    );
  }
  return {
    name,
    pfad: rest,
    ...(variante === undefined ? {} : { variante }),
    ...(modus === undefined ? {} : { modus }),
  };
}

// Optionale Leit-Tokens vor dem absoluten Pfad, in beliebiger Reihenfolge; ohne sie bleibt die Zeile gültig.
function parseLeitTokens(rest: string, i: number): { rest: string; variante?: string; modus?: Ablage } {
  let variante: string | undefined;
  let modus: Ablage | undefined;
  while (rest.startsWith(VARIANTE) || rest.startsWith(ABLAGE)) {
    const ende = rest.search(/\s/);
    const token = ende < 0 ? rest : rest.slice(0, ende);
    rest = ende < 0 ? "" : rest.slice(ende).trim();
    if (token.startsWith(VARIANTE)) variante = token.slice(VARIANTE.length);
    else modus = pruefeModus(token, i);
  }
  return { rest, ...(variante === undefined ? {} : { variante }), ...(modus === undefined ? {} : { modus }) };
}

function pruefeModus(token: string, i: number): Ablage {
  const wert = token.slice(ABLAGE.length) as Ablage;
  if (!MODI.includes(wert)) {
    throw new Abbruch(
      `${EXTERNE_QUELLEN}, Zeile ${i + 1}: „${token}“ ist kein Ablage-Modus (erwartet ablage:referenz, ablage:kopie oder ablage:inhalt).`,
      2,
    );
  }
  return wert;
}

/** Varianten: Der Haupteintrag muss vorher stehen, keine Variante sein; beide müssen Dateien sein (kein Ordner). */
function pruefeVarianten(eintraege: Eintrag[]): void {
  eintraege.forEach((e, i) => {
    if (e.variante === undefined) return;
    const haupt = eintraege.slice(0, i).find((h) => h.name === e.variante);
    if (!haupt || haupt.variante !== undefined) {
      throw new Abbruch(
        `${EXTERNE_QUELLEN}: „${e.name}“ ist Variante von „${e.variante}“; der Haupteintrag muss weiter oben stehen und selbst keine Variante sein.`,
        2,
      );
    }
    for (const x of [e, haupt]) {
      if (existsSync(x.pfad) && !statSync(x.pfad).isFile()) {
        throw new Abbruch(
          `${EXTERNE_QUELLEN}: „${x.name}“ gehört zu einem Paket und muss eine Datei sein, kein Ordner.`,
          2,
        );
      }
    }
  });
}

/**
 * Alle Dateien der externen Einträge, nur gelesen. Versteckte Dateien und Office-Sperrdateien (~$…) fallen weg.
 * Varianten eines Format-Pakets fallen ebenfalls weg, außer sie sind schon Quelle im Register: Eine erfasste
 * Datei bleibt erreichbar, damit Änderungen am Original weiter auffallen.
 */
export function externeDateien(wurzel: string, register: Register): ExterneDatei[] {
  const gefunden: ExterneDatei[] = [];
  const eintraege = ladeEintraege(wurzel);
  const erfasst = new Set(register.quellen.map((q) => q.pfad));
  const keineQuelle = new Set(bildePakete(eintraege).flatMap((p) => p.varianten));
  for (const { name, pfad } of eintraege) {
    if (!existsSync(pfad))
      throw new Abbruch(
        `Externe Quelle „${name}“ (${pfad}) ist im Container nicht eingehängt. Existiert der Pfad auf dem Rechner, ` +
          `den Launcher aus dem Brain-Ordner mit --extern aufrufen (er liest das Register aus BRAIN_WURZEL und hängt die Pfade ein); ` +
          `fehlt er, den Eintrag in ${EXTERNE_QUELLEN} prüfen.`,
        1,
      );
    if (statSync(pfad).isFile()) {
      if (keineQuelle.has(name) && !erfasst.has(externerOrt(name))) continue;
      gefunden.push({ pfad: externerOrt(name), name, original: pfad, ort: name });
      continue;
    }
    const dateien: string[] = [];
    const besuche = (ordner: string) => {
      for (const e of readdirSync(ordner, { withFileTypes: true })) {
        if (e.name.startsWith(".") || e.name.startsWith("~$")) continue;
        const voll = join(ordner, e.name);
        if (e.isDirectory()) besuche(voll);
        else if (e.isFile()) dateien.push(voll);
      }
    };
    besuche(pfad);
    for (const voll of dateien.sort((a, b) => a.localeCompare(b))) {
      const rel = relative(pfad, voll).split(sep).join("/");
      gefunden.push({
        pfad: externerOrt(name, pruefsumme(rel).slice(0, 12)),
        name,
        original: voll,
        ort: `${name}/${rel}`,
      });
    }
  }
  return gefunden;
}

const QUELLE = "quelle:";

/**
 * Nur die gewählten externen Dateien. Eine Auswahl ist
 * - <name> (ganzer Eintrag) oder <name>/<relativer Pfad> einer Datei oder eines Unterordners,
 * - quelle:<id> (das Original einer schon erfassten Quelle) oder
 * - extern:<name>[/<kennung>] (Ort im Quellenregister).
 * So lässt sich eine bestehende Quelle gezielt prüfen, ohne ihren echten Pfad zu kennen.
 * Trifft eine Auswahl nichts, Abbruch.
 */
export function waehleAus(dateien: ExterneDatei[], auswahl: string[], register: Register): ExterneDatei[] {
  if (auswahl.length === 0) return dateien;
  const orte = auswahl.map((a) => registerOrt(a, register));
  const trifft = (d: ExterneDatei, a: string, ort: string | undefined) =>
    ort !== undefined ? d.pfad === ort : d.ort === a || d.ort.startsWith(`${ohneEndSchraegstriche(a)}/`);
  const ohneTreffer = auswahl.filter((a, i) => !dateien.some((d) => trifft(d, a, orte[i])));
  if (ohneTreffer.length > 0) {
    throw new Abbruch(
      `Keine externe Datei zur Auswahl: ${ohneTreffer.join(", ")} (erwartet <name>, <name>/<relativer Pfad>, quelle:<id> oder extern:…).`,
      2,
    );
  }
  return dateien.filter((d) => auswahl.some((a, i) => trifft(d, a, orte[i])));
}

/** Schrägstriche am Ende abschneiden (wie /\/+$/), ohne Regex: die Regex wäre bei langen Folgen quadratisch. */
function ohneEndSchraegstriche(text: string): string {
  let ende = text.length;
  while (ende > 0 && text[ende - 1] === "/") ende--;
  return text.slice(0, ende);
}

/** Register-Ort zu quelle:<id> bzw. extern:…; undefined für eine Auswahl nach Ort im Ordner. */
function registerOrt(auswahl: string, register: Register): string | undefined {
  if (istExtern(auswahl)) return auswahl;
  if (!auswahl.startsWith(QUELLE)) return undefined;
  const id = auswahl.slice(QUELLE.length);
  const quelle = register.quellen.find((q) => q.id === id);
  if (!quelle) throw new Abbruch(`Auswahl ${auswahl}: keine Quelle „${id}“ im Quellenregister.`, 2);
  if (!istExtern(quelle.pfad)) {
    throw new Abbruch(
      `Auswahl ${auswahl}: Herkunft der Quelle „${id}“ ist unbekannt (nur als Kopie erfasst); erst mit ./brain fassungen --extern --nur-zuordnen zuordnen.`,
      2,
    );
  }
  return quelle.pfad;
}
