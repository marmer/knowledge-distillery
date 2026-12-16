// Quellenregister: welche Quellen mit welchen Fassungen bekannt sind (raw/quellenregister.json).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { QUELLENREGISTER, absolut } from "../wurzel.ts";

export type Fassung = {
  /** SHA-256 der Datei, hexadezimal */
  pruefsumme: string;
  /** Kopie der Fassung, relativ zur Wurzel */
  datei: string;
  /** Zeitpunkt, zu dem die Fassung erkannt wurde (ISO 8601) */
  erkannt: string;
};

export type Quelle = {
  /** Stabile Kennung, aus dem Dateinamen abgeleitet */
  id: string;
  /** Ort der Quelle, relativ zur Wurzel */
  pfad: string;
  /** Älteste zuerst */
  fassungen: Fassung[];
};

export type Register = { quellen: Quelle[] };

export function ladeRegister(wurzel: string): Register {
  const datei = absolut(wurzel, QUELLENREGISTER);
  if (!existsSync(datei)) return { quellen: [] };
  return JSON.parse(readFileSync(datei, "utf8")) as Register;
}

export function speichereRegister(wurzel: string, register: Register): void {
  register.quellen.sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(absolut(wurzel, QUELLENREGISTER), JSON.stringify(register, null, 2) + "\n");
}

export function letzteFassung(quelle: Quelle): Fassung | undefined {
  return quelle.fassungen.at(-1);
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

/** Striche am Anfang und Ende abschneiden (wie /^-+|-+$/g), ohne Regex: das Endmuster wäre bei langen Strich-Folgen quadratisch. */
function ohneRandStriche(text: string): string {
  let anfang = 0;
  let ende = text.length;
  while (anfang < ende && text[anfang] === "-") anfang++;
  while (ende > anfang && text[ende - 1] === "-") ende--;
  return text.slice(anfang, ende);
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
