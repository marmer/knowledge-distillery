// Quellenregister: welche Quellen mit welchen Fassungen bekannt sind (raw/quellenregister.json).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { QUELLENREGISTER, absolut } from "../wurzel.ts";
import { ohneRandStriche } from "../striche.ts";

/** Ablage einer Fassung: kopie (Bytes in raw/), referenz (nur Pointer auf das externe Original), inhalt (nur extrahierter Inhalt) — Spec #195. */
export type Ablage = "kopie" | "referenz" | "inhalt";

export type Fassung = {
  /** SHA-256 der Datei, hexadezimal */
  pruefsumme: string;
  /** Kopie der Fassung, relativ zur Wurzel */
  datei: string;
  /** Zeitpunkt, zu dem die Fassung erkannt wurde (ISO 8601) */
  erkannt: string;
  /** Ablage der Fassung; fehlt das Feld, gilt „kopie“ (Bestandsregister bleiben gültig, Spec #195) */
  ablage?: Ablage;
};

export type Quelle = {
  /** Stabile Kennung, aus dem Dateinamen abgeleitet */
  id: string;
  /** Ort der Quelle, relativ zur Wurzel */
  pfad: string;
  /** Portabler Verweis auf das Original: URL, DOI, ISBN oder relativer Pfad ab Nextcloud-Root — nie ein absoluter lokaler Pfad (Spec #195) */
  locator?: string;
  /** Älteste zuerst */
  fassungen: Fassung[];
};

export type Register = { quellen: Quelle[] };

/** Warum das Speichern des Registers abgelehnt wird: `art` ist maschinenlesbar, `grund` der Meldungstext für Menschen. */
export type Ablehnung = { art: "ungueltiger-locator"; grund: string };

export function ladeRegister(wurzel: string): Register {
  const datei = absolut(wurzel, QUELLENREGISTER);
  if (!existsSync(datei)) return { quellen: [] };
  return JSON.parse(readFileSync(datei, "utf8")) as Register;
}

/**
 * Speichert das Register (Quellen aufsteigend nach id). Ein ungültiger locator (vom Menschen
 * editierbare Registerdaten) ist ein erwartbarer Fehler und wird als Ablehnung zurückgegeben,
 * statt zu werfen; ohne Ablehnung ist gespeichert (undefined).
 */
export function speichereRegister(wurzel: string, register: Register): Ablehnung | undefined {
  for (const quelle of register.quellen) {
    if (quelle.locator !== undefined && !istZulaessigerLocator(quelle.locator)) {
      return {
        art: "ungueltiger-locator",
        grund:
          `Ungültiger locator für Quelle „${quelle.id}“: „${quelle.locator}“ — nur URL, DOI, ISBN oder relativer ` +
          `Pfad ab Nextcloud-Root, keine absoluten lokalen Pfade (Spec #195)`,
      };
    }
  }
  register.quellen.sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(absolut(wurzel, QUELLENREGISTER), JSON.stringify(register, null, 2) + "\n");
  return undefined;
}

/** Ablage einer Fassung; ein älterer Eintrag ohne das Feld ist eine kopie (Spec #195). */
export function ablageDer(fassung: Fassung): Ablage {
  return fassung.ablage ?? "kopie";
}

const LOCATOR_URL = /^https?:\/\/\S+$/i;
const LOCATOR_DOI = /^(?:doi:\s*)?10\.\d{4,9}\/\S+$/i;

/** ISBN-10 oder ISBN-13, mit oder ohne Trennstriche. */
function istIsbn(text: string): boolean {
  const norm = text.replace(/[- ]/g, "").toUpperCase();
  return /^97[89]\d{10}$/.test(norm) || /^\d{9}[\dX]$/.test(norm);
}

/** Relativer Pfad ab Nextcloud-Root: kein absoluter lokaler Pfad, kein „..“, keine Windows-Sonderfälle. */
function istRelativerPfad(text: string): boolean {
  if (text.length === 0 || text.includes("\\") || text.includes(":") || text.includes("\0")) return false;
  if (text.startsWith("/") || text.startsWith("~")) return false;
  if (/^[A-Za-z]:/.test(text)) return false;
  return text.split("/").every((teil) => teil !== "" && teil !== "..");
}

/** Whitelist für portable Locatoren (Spec #195): URL, DOI, ISBN oder relativer Pfad ab Nextcloud-Root. */
export function istZulaessigerLocator(locator: string): boolean {
  return LOCATOR_URL.test(locator) || LOCATOR_DOI.test(locator) || istIsbn(locator) || istRelativerPfad(locator);
}

export function letzteFassung(quelle: Quelle): Fassung | undefined {
  return quelle.fassungen.at(-1);
}

/**
 * Die Quelle, zu der die Fassung im Register gehört (an der Objekt-Identität oder an datei +
 * Prüfsumme). Die eine Naht für den Lookup „Fassung → Quelle“ (Spec #202, Ticket #206).
 */
export function quelleZuFassung(register: Register, fassung: Fassung): Quelle | undefined {
  return register.quellen.find((q) =>
    q.fassungen.some((f) => f === fassung || (f.datei === fassung.datei && f.pruefsumme === fassung.pruefsumme)),
  );
}

/**
 * Quelle und Fassung zur Fassungs-Datei (registerweit eindeutiger Identifikator der Fassung).
 * Die eine Naht für den Lookup „Datei → Quelle/Fassung“ (Spec #202, Ticket #206).
 */
export function fassungZuDatei(register: Register, datei: string): { quelle: Quelle; fassung: Fassung } | undefined {
  for (const quelle of register.quellen) {
    const fassung = quelle.fassungen.find((f) => f.datei === datei);
    if (fassung) return { quelle, fassung };
  }
  return undefined;
}

/** SHA-256 eines Inhalts, hexadezimal: Grundlage für Fassungen, Zuordnung und „doppelt“. */
export function pruefsumme(inhalt: Buffer | string): string {
  return createHash("sha256").update(inhalt).digest("hex");
}

/** Präfix im Register für Quellen, die auf ein Original in einer externen Quelle zeigen. */
const EXTERN = "extern:";

/** Register-Ort einer externen Datei: extern:<name> oder extern:<name>/<kennung>. */
export function externerOrt(name: string, kennung?: string): string {
  return kennung === undefined ? `${EXTERN}${name}` : `${EXTERN}${name}/${kennung}`;
}

/** Zeigt die Quelle auf ein Original (extern:…)? Sonst ist ihre Herkunft unbekannt. */
export function istExtern(pfad: string): boolean {
  return pfad.startsWith(EXTERN);
}

/** Name der externen Quelle aus dem Register-Ort (`extern:<name>[/<kennung>]` → `<name>`); null bei anderem Ort. */
export function externerName(pfad: string): string | null {
  return istExtern(pfad) ? pfad.slice(EXTERN.length).split("/")[0] : null;
}

/** Kennung aus beliebigem Text: a-z, 0-9 und „-“ (Umlaute umgeschrieben); leer, wenn nichts übrig bleibt. */
export function kennungAusText(text: string): string {
  const roh = text
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-");
  return ohneRandStriche(roh);
}

/**
 * Neue, im Register eindeutige Kennung: aus der angegebenen Kennung (Auswahl, #320), sonst aus dem Dateinamen.
 * Besteht die Basis nur aus Sonderzeichen, heißt sie „quelle“.
 */
export function neueId(register: Register, pfad: string, kennung?: string): string {
  const basis = kennungAusText(kennung ?? basename(pfad, extname(pfad))) || "quelle";
  const vergeben = new Set(register.quellen.map((q) => q.id));
  let id = basis;
  for (let n = 2; vergeben.has(id); n++) id = `${basis}-${n}`;
  return id;
}
