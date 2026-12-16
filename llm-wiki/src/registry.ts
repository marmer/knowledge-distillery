// Registry (ADR 0007, ADR 0008): die Brains, die die Oberfläche kennt, mit Name, Wurzel (lokaler, absoluter Pfad)
// und optionaler Gruppe. Die Datei ist rechnerspezifisch und liegt im Nutzerverzeichnis
// ($XDG_CONFIG_HOME/brain-engine/registry.json, sonst ~/.config/...), damit alle Engine-Klone auf dem Rechner
// dieselbe Registry sehen. BRAIN_REGISTRY nennt einen anderen Ort. Brains sind standardmäßig voneinander isoliert:
// darfGemeinsam ist die einzige Stelle der Isolationsregel; spätere Aggregationen müssen sie fragen.
import {
  chmodSync,
  chownSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { Abbruch } from "./abbruch.ts";
import { ENGINE } from "./wurzel.ts";

export type BrainEintrag = { name: string; wurzel: string; gruppe?: string; port?: number; autostart?: boolean };
export type Registry = { brains: BrainEintrag[] };

/** Format der Registry-Datei. Nur additive Änderungen innerhalb einer Version; eine höhere Version lehnt jede
 * ältere Engine ab, statt sie zu verändern. Fehlt das Feld, gilt die Datei als Version 1 (Altbestand). */
export const REGISTRY_VERSION = 1;

/** Ort der Registry innerhalb der Engine (vor ADR 0008); wird nur noch für die Übernahme gelesen. */
export const REGISTRY_DATEI = ".brain/registry.json";

const NAME = /^[a-z0-9][a-z0-9-]*$/;

/** Brain-Ports (Spec #393): 39000 gehört dem Portal, 39001 der Beispiel-Instanz, die Brains beginnen bei 39002. */
export const PORTAL_PORT = 39000;
export const BEISPIEL_PORT = 39001;
export const ERSTER_BRAIN_PORT = 39002;
const MIN_PORT = 1024;
const MAX_PORT = 65535;

export const istBrainPort = (wert: unknown): wert is number =>
  typeof wert === "number" && Number.isInteger(wert) && wert >= MIN_PORT && wert <= MAX_PORT;

/** Vergabe eines Brain-Ports, rein: Der Wunsch gilt, wenn ihn kein Eintrag trägt und er nicht reserviert ist
 * (Portal, Beispiel-Instanz); sonst der niedrigste freie Port ab 39002. `abweichung` nennt den abgelehnten Wunsch. */
export function vergebePort(eintraege: { port?: number }[], wunsch?: number): { port: number; abweichung?: number } {
  const belegt = new Set(eintraege.flatMap((e) => (e.port === undefined ? [] : [e.port])));
  belegt.add(PORTAL_PORT).add(BEISPIEL_PORT);
  if (wunsch !== undefined && !belegt.has(wunsch)) return { port: wunsch };
  let port = ERSTER_BRAIN_PORT;
  while (belegt.has(port)) port++;
  return wunsch === undefined ? { port } : { port, abweichung: wunsch };
}

/** Prüft einen ausdrücklich genannten Port (--port, ./brain port): gültig und von keinem anderen Brain getragen. */
function pruefeAusdruecklich(eintraege: { name?: unknown; port?: unknown }[], port: unknown, selbst?: string): number {
  if (!istBrainPort(port))
    throw new Abbruch(`Ungültiger Port „${String(port)}“: ganze Zahl von ${MIN_PORT} bis ${MAX_PORT}.`, 1);
  if (port === PORTAL_PORT || port === BEISPIEL_PORT) {
    throw new Abbruch(`Port ${port} ist reserviert (${PORTAL_PORT} Portal, ${BEISPIEL_PORT} Beispiel-Instanz).`, 1);
  }
  const trager = eintraege.find((e) => e.port === port && e.name !== selbst);
  if (trager) throw new Abbruch(`Port ${port} ist schon an das Brain „${String(trager.name)}“ vergeben.`, 1);
  return port;
}

/** Liest den Wunsch-Port aus oberflaeche.port der Brain-Konfiguration (ungültig oder fehlend: kein Wunsch). */
function wunschPort(wurzel: string): number | undefined {
  try {
    const k = JSON.parse(readFileSync(join(wurzel, "brain-konfig.json"), "utf8")) as {
      oberflaeche?: { port?: unknown };
    };
    return istBrainPort(k.oberflaeche?.port) ? k.oberflaeche.port : undefined;
  } catch {
    return undefined;
  }
}

/** Parst den Wert von --port; Abbruch bei Nicht-Zahlen. */
export function portArgument(text: string): number {
  if (!/^\d+$/.test(text))
    throw new Abbruch(`Ungültiger Port „${text}“: ganze Zahl von ${MIN_PORT} bis ${MAX_PORT}.`, 1);
  return Number(text);
}

export const istRegistryName = (name: string): boolean => NAME.test(name);

/** Standardort im Nutzerverzeichnis nach der XDG-Basisverzeichnis-Spezifikation (XDG_CONFIG_HOME, sonst ~/.config). */
export function standardPfad(): string {
  const konfig = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(konfig, "brain-engine", "registry.json");
}

/** Liegt die Registry am Standardort? Ohne BRAIN_REGISTRY ja; der Launcher setzt BRAIN_REGISTRY immer und
 * kennzeichnet den Standard mit BRAIN_REGISTRY_STANDARD=ja. */
export function istStandard(): boolean {
  return !process.env.BRAIN_REGISTRY || process.env.BRAIN_REGISTRY_STANDARD === "ja";
}

/** Der Ort der Registry: BRAIN_REGISTRY oder der Standardort. */
export function registryPfad(): string {
  return process.env.BRAIN_REGISTRY || standardPfad();
}

/** Altbestand: die Registry innerhalb des Engine-Klons, aus der vor ADR 0008 gelesen wurde. */
export function altPfad(): string {
  return join(ENGINE, REGISTRY_DATEI);
}

/** Die Isolationsregel: Zwei Brains dürfen nur gemeinsam durchsucht oder abgefragt werden, wenn beide
 * derselben ausdrücklich benannten Gruppe angehören. Ohne Gruppe oder bei unbekanntem Namen: nein.
 * Ein Brain mit sich selbst ist trivial erlaubt (sofern es bekannt ist). */
export function darfGemeinsam(registry: Registry, a: string, b: string): boolean {
  const x = registry.brains.find((brain) => brain.name === a);
  const y = registry.brains.find((brain) => brain.name === b);
  if (!x || !y) return false;
  if (x === y) return true;
  return x.gruppe !== undefined && x.gruppe === y.gruppe;
}

/** Liest die Datei als JSON; eine kaputte Datei bricht mit klarer Meldung ab. */
function leseJson(datei: string): unknown {
  try {
    return JSON.parse(readFileSync(datei, "utf8"));
  } catch (fehler) {
    throw new Abbruch(`Registry ${datei} ist kein gültiges JSON (${(fehler as Error).message}).`, 1);
  }
}

/** Format-Version: fehlt sie, gilt die Datei als Version 1; eine höhere wird abgelehnt (die Datei bleibt unverändert). */
function pruefeVersion(roh: unknown, datei: string): void {
  const version = (roh as { version?: unknown } | null)?.version;
  if (version !== undefined && (!Number.isInteger(version) || (version as number) < 1)) {
    throw new Abbruch(`Registry ${datei}: Feld "version" ist keine gültige Versionsnummer.`, 1);
  }
  if (typeof version === "number" && version > REGISTRY_VERSION) {
    throw new Abbruch(
      `Registry ${datei} hat Format-Version ${version}; diese Engine kennt bis ${REGISTRY_VERSION}. Engine aktualisieren (./brain einrichten im Brain-Ordner nach git pull der Engine), es wird nichts verändert.`,
      1,
    );
  }
}

function pruefeEintragName(wert: unknown, wo: string): string {
  if (typeof wert !== "string" || !NAME.test(wert)) {
    throw new Abbruch(`${wo}: Name fehlt oder ist ungültig (Kleinbuchstaben, Ziffern und „-“, kein Leerzeichen).`, 1);
  }
  return wert;
}

function pruefeEintragWurzel(wert: unknown, wo: string, name: string): string {
  if (typeof wert !== "string" || !isAbsolute(wert)) {
    throw new Abbruch(`${wo} (${name}): wurzel muss ein absoluter lokaler Pfad sein.`, 1);
  }
  return wert;
}

function pruefeEintragGruppe(wert: unknown, wo: string, name: string): void {
  if (wert !== undefined && (typeof wert !== "string" || wert === "")) {
    throw new Abbruch(`${wo} (${name}): gruppe muss ein nichtleerer Text sein.`, 1);
  }
}

function pruefeEintragPort(wert: unknown, wo: string, name: string): void {
  if (wert !== undefined && !istBrainPort(wert)) {
    throw new Abbruch(`${wo} (${name}): port muss eine ganze Zahl von ${MIN_PORT} bis ${MAX_PORT} sein.`, 1);
  }
}

function pruefeEintragAutostart(wert: unknown, wo: string, name: string): void {
  if (wert !== undefined && typeof wert !== "boolean") {
    throw new Abbruch(`${wo} (${name}): autostart muss true oder false sein.`, 1);
  }
}

/** Liest einen Eintrag der Liste brains und prüft ihn in fester Reihenfolge; `bisherige` sind die schon gelesenen
 * Einträge (für die Dopplungsprüfung). Gibt den Eintrag nur mit den Feldern zurück, die die Datei trägt. */
function liesEintrag(roh: unknown, wo: string, bisherige: BrainEintrag[]): BrainEintrag {
  const e = (roh ?? {}) as Partial<BrainEintrag>;
  const name = pruefeEintragName(e.name, wo);
  const wurzel = pruefeEintragWurzel(e.wurzel, wo, name);
  pruefeEintragGruppe(e.gruppe, wo, name);
  if (bisherige.some((b) => b.name === name)) {
    throw new Abbruch(`${wo}: Name „${name}“ kommt doppelt vor.`, 1);
  }
  pruefeEintragPort(e.port, wo, name);
  pruefeEintragAutostart(e.autostart, wo, name);
  return {
    name,
    wurzel,
    ...(e.gruppe ? { gruppe: e.gruppe } : {}),
    ...(e.port !== undefined ? { port: e.port } : {}),
    ...(e.autostart !== undefined ? { autostart: e.autostart } : {}),
  };
}

/** Liest und prüft die Registry-Datei; Abbruch mit klarer Meldung bei fehlender oder ungültiger Datei. */
export function ladeRegistry(datei: string = registryPfad()): Registry {
  if (!existsSync(datei)) {
    throw new Abbruch(
      `Keine Registry gefunden: ${datei}. Sie ist eine JSON-Datei {"brains": [{"name": "…", "wurzel": "/absoluter/pfad", "gruppe": "…"}]} (Gruppe optional); BRAIN_REGISTRY nennt einen anderen Ort.`,
      1,
    );
  }
  const roh = leseJson(datei);
  pruefeVersion(roh, datei);
  const liste = (roh as { brains?: unknown } | null)?.brains;
  if (!Array.isArray(liste)) throw new Abbruch(`Registry ${datei}: Feld "brains" (Liste) fehlt.`, 1);
  const brains: BrainEintrag[] = [];
  for (const [i, e] of liste.entries()) {
    brains.push(liesEintrag(e, `Registry ${datei}, Eintrag ${i + 1}`, brains));
  }
  return { brains };
}

/** Wie ladeRegistry, aber eine fehlende Datei gilt als leere Registry (noch kein Brain eingerichtet): für die
 * lesenden Übersichten portal und liste. Eine vorhandene, kaputte Datei bleibt ein Abbruch. */
export function ladeRegistryOderLeer(datei: string = registryPfad()): Registry {
  return existsSync(datei) ? ladeRegistry(datei) : { brains: [] };
}

/** Striche am Anfang und Ende abschneiden (wie /^-+|-+$/g), ohne Regex: das Endmuster wäre bei langen Strich-Folgen quadratisch. */
function ohneRandStriche(text: string): string {
  let anfang = 0;
  let ende = text.length;
  while (anfang < ende && text[anfang] === "-") anfang++;
  while (ende > anfang && text[ende - 1] === "-") ende--;
  return text.slice(anfang, ende);
}

/** Registry-Name aus einem Text (Titel der Oberfläche oder Ordnername): Umlaute aufgelöst, Kleinbuchstaben,
 * alles andere zu „-“. Leer, wenn nichts Brauchbares übrig bleibt. */
export function namenAus(text: string): string {
  const roh = text
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("Ä", "ae")
    .replaceAll("Ö", "oe")
    .replaceAll("Ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  return ohneRandStriche(roh);
}

/** Name für ein Brain: ausdrücklich gewählt, sonst aus oberflaeche.titel der Konfiguration, sonst aus dem Ordnernamen. */
export function wunschName(wurzel: string, ausdruecklich?: string): string {
  if (ausdruecklich !== undefined) {
    if (!NAME.test(ausdruecklich)) {
      throw new Abbruch(`Ungültiger Name „${ausdruecklich}“: Kleinbuchstaben, Ziffern und „-“, kein Leerzeichen.`);
    }
    return ausdruecklich;
  }
  let titel: unknown;
  try {
    const konfiguration = JSON.parse(readFileSync(join(wurzel, "brain-konfig.json"), "utf8")) as {
      oberflaeche?: { titel?: unknown };
    };
    titel = konfiguration.oberflaeche?.titel;
  } catch {
    titel = undefined;
  }
  for (const quelle of [typeof titel === "string" ? titel : "", basename(wurzel)]) {
    const name = namenAus(quelle);
    if (name !== "") return name;
  }
  throw new Abbruch(
    `Aus Titel und Ordnername von ${wurzel} lässt sich kein Name ableiten; bitte --name <name> angeben.`,
  );
}

export type Registrierung = {
  datei: string;
  name: string;
  status: "neu" | "vorhanden";
  start: string;
  /** Brain-Port des Eintrags (bei nurPruefen der, den die Vergabe ergäbe). */
  port: number;
  /** Gesetzt, wenn der Wunsch-Port aus der Brain-Konfiguration vergeben war und ein anderer gewählt wurde. */
  portHinweis?: string;
  /** Gesetzt, wenn die Einträge beim Schreiben aus der alten Engine-Registry übernommen wurden (ADR 0008). */
  uebernommen?: string;
};

const gleicherPfad = (a: string, b: string): boolean => {
  if (resolve(a) === resolve(b)) return true;
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return false;
  }
};

function schreibeAtomar(datei: string, roh: Record<string, unknown>): void {
  roh.version ??= REGISTRY_VERSION;
  mkdirSync(dirname(datei), { recursive: true });
  const temp = `${datei}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(roh, null, 2)}\n`);
  // Besitzer und Rechte der bestehenden Datei bleiben (das Portal schreibt als root im Container, die Datei gehört dem Nutzer).
  try {
    const alt = statSync(datei);
    chownSync(temp, alt.uid, alt.gid);
    chmodSync(temp, alt.mode & 0o777);
  } catch {
    // Datei neu oder Besitzer nicht änderbar: der Standard genügt
  }
  renameSync(temp, datei);
}

/** Der Inhalt einer Registry-Datei für Schreibvorgänge; Felder und Einträge bleiben, wie sie gelesen wurden. */
type RegistryRoh = { brains: Record<string, unknown>[] } & Record<string, unknown>;

const startBefehl = (name: string): string => `./startBrainUI.sh start ${name}`;

/** Der Stand für registriere: die Nutzer-Registry; fehlt sie, übernimmt der Standardort die alte Engine-Registry. */
function ladeStand(datei: string, alt: string): { roh: RegistryRoh; uebernommen?: string } {
  if (existsSync(datei)) {
    ladeRegistry(datei); // Abbruch mit klarer Meldung bei kaputter Datei
    return { roh: JSON.parse(readFileSync(datei, "utf8")) };
  }
  if (istStandard() && existsSync(alt)) {
    ladeRegistry(alt); // Abbruch bei kaputter Altdatei oder neuerer Version
    return { roh: JSON.parse(readFileSync(alt, "utf8")), uebernommen: alt };
  }
  return { roh: { brains: [] } };
}

/** Ein neuer Name darf nicht schon für eine andere Wurzel in der Registry stehen. */
function pruefeNameFrei(brains: Record<string, unknown>[], name: string, datei: string): void {
  const belegt = brains.find((b) => b.name === name);
  if (belegt) {
    throw new Abbruch(
      `Der Name „${name}“ ist in der Registry ${datei} schon für ${String(belegt.wurzel)} vergeben. Bitte mit --name <name> einen anderen wählen.`,
      1,
    );
  }
}

/** Ausdrücklicher Port (--port, ./brain port): gültig und frei; ein schon vergebener Port des Brains bleibt, Abweichung ist ein Abbruch. */
function ausdruecklichePort(
  brains: Record<string, unknown>[],
  portWunsch: number,
  eintrag: Record<string, unknown>,
): { port: number; neu: boolean } {
  const port = pruefeAusdruecklich(brains, portWunsch, String(eintrag.name));
  const bisher = eintrag.port;
  if (bisher !== undefined && bisher !== port) {
    throw new Abbruch(
      `Das Brain „${String(eintrag.name)}“ hat schon den Brain-Port ${typeof bisher === "number" ? bisher : JSON.stringify(bisher)}; ./brain port ${String(eintrag.name)} ${port} ändert ihn.`,
      1,
    );
  }
  return { port, neu: bisher === undefined };
}

/** Vergibt einen Port ohne Angabe und ohne bisherigen: der Wunsch aus der Brain-Konfiguration, sonst der niedrigste freie. */
function automatischerPort(
  brains: Record<string, unknown>[],
  wurzel: string,
): { port: number; neu: true; hinweis?: string } {
  const vergabe = vergebePort(brains as { port?: number }[], wunschPort(wurzel));
  const hinweis =
    vergabe.abweichung === undefined
      ? undefined
      : `Wunsch-Port ${vergabe.abweichung} aus brain-konfig.json ist vergeben oder reserviert; Brain-Port ${vergabe.port} vergeben.`;
  return { port: vergabe.port, neu: true, hinweis };
}

/** Der Brain-Port eines Eintrags bei registriere: Die Angabe gilt vor dem bisherigen Port, der bisherige vor der Vergabe. */
function bestimmePort(
  brains: Record<string, unknown>[],
  wurzel: string,
  eintrag: Record<string, unknown>,
  portWunsch?: number,
): { port: number; neu: boolean; hinweis?: string } {
  if (portWunsch !== undefined) return ausdruecklichePort(brains, portWunsch, eintrag);
  if (typeof eintrag.port === "number") return { port: eintrag.port, neu: false };
  return automatischerPort(brains, wurzel);
}

/** Trägt ein Brain (Name, Wurzel) in die Registry ein, idempotent: Steht die Wurzel schon drin, bleibt alles
 * unverändert (kein Umbenennen); ist der Name für eine andere Wurzel belegt, Abbruch mit Hinweis auf --name.
 * Jedes Brain bekommt einen Brain-Port (vergebePort): ausdrücklich `port`, sonst der Wunsch aus der Brain-Konfiguration,
 * sonst der niedrigste freie; ein schon eingetragenes Brain ohne Port bekommt ihn nachträglich, ein vergebener bleibt
 * stabil (ein abweichendes `port` bei vorhandenem Port: Abbruch, ./brain port ändert ihn).
 * Gibt es noch keine Nutzer-Registry, aber eine alte Engine-Registry (ohne BRAIN_REGISTRY), werden ihre Einträge
 * beim ersten Schreiben übernommen; die alte Datei bleibt unberührt. Die Datei wird bei Bedarf samt Ordner
 * angelegt und atomar ersetzt (temporäre Datei, umbenennen); alle übrigen Felder und Einträge bleiben, wie sie
 * sind. `nurPruefen` ändert nichts (Vorabprüfung vor dem Anlegen). */
export function registriere(
  wurzel: string,
  ausdruecklich?: string,
  nurPruefen = false,
  alt: string = altPfad(),
  portWunsch?: number,
): Registrierung {
  const datei = registryPfad();
  const name = wunschName(wurzel, ausdruecklich);
  const { roh, uebernommen } = ladeStand(datei, alt);
  const vorhanden = roh.brains.find((b) => typeof b.wurzel === "string" && gleicherPfad(b.wurzel, wurzel));
  if (!vorhanden) pruefeNameFrei(roh.brains, name, datei);
  const eintrag: Record<string, unknown> = vorhanden ?? { name, wurzel: resolve(wurzel) };
  const vergabe = bestimmePort(roh.brains, wurzel, eintrag, portWunsch);
  if (vergabe.neu) eintrag.port = vergabe.port;
  if (!nurPruefen && (uebernommen || !vorhanden || vergabe.neu)) {
    if (!vorhanden) roh.brains.push(eintrag);
    schreibeAtomar(datei, roh);
  }
  const genannt = String(eintrag.name);
  return {
    datei,
    name: genannt,
    status: vorhanden ? "vorhanden" : "neu",
    start: startBefehl(genannt),
    port: vergabe.port,
    ...(vergabe.hinweis ? { portHinweis: vergabe.hinweis } : {}),
    ...(uebernommen ? { uebernommen } : {}),
  };
}

/** Weist einem Brain der Registry einen anderen Port zu (./brain port). Ein von einem anderen Brain getragener,
 * reservierter oder ungültiger Port wird abgelehnt; die Datei bleibt dann unverändert, fremde Felder bleiben erhalten. */
export function setzePort(name: string, port: number): { datei: string; bisher?: number } {
  const datei = registryPfad();
  ladeRegistry(datei);
  const roh = JSON.parse(readFileSync(datei, "utf8")) as { brains: Record<string, unknown>[] } & Record<
    string,
    unknown
  >;
  const eintrag = roh.brains.find((b) => b.name === name);
  if (!eintrag) {
    throw new Abbruch(`Kein Brain „${name}“ in der Registry ${datei}. ./brain liste zeigt die Namen.`, 1);
  }
  pruefeAusdruecklich(roh.brains, port, name);
  const bisher = typeof eintrag.port === "number" ? eintrag.port : undefined;
  eintrag.port = port;
  schreibeAtomar(datei, roh);
  return { datei, ...(bisher !== undefined ? { bisher } : {}) };
}

/** Setzt oder löscht `autostart` eines Brains in der Registry (Schalter im Portal): `an` schreibt true, sonst wird das
 * Feld entfernt (ein fehlendes Feld bedeutet „nicht automatisch“). Fremde Felder und Einträge bleiben, wie sie sind;
 * unbekannter Name oder kaputte Datei: Abbruch ohne Änderung; ist der Zustand schon erreicht, wird nichts geschrieben. */
export function setzeAutostart(name: string, an: boolean, datei: string = registryPfad()): void {
  ladeRegistry(datei);
  const roh = JSON.parse(readFileSync(datei, "utf8")) as { brains: Record<string, unknown>[] } & Record<
    string,
    unknown
  >;
  const eintrag = roh.brains.find((b) => b.name === name);
  if (!eintrag) {
    throw new Abbruch(`Kein Brain „${name}“ in der Registry ${datei}. ./brain liste zeigt die Namen.`, 1);
  }
  if ((eintrag.autostart === true) === an) return;
  if (an) eintrag.autostart = true;
  else delete eintrag.autostart;
  schreibeAtomar(datei, roh);
}
