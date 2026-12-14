// Brain-Zugang (ADR 0007): einziger Ort, der Konfiguration, Format-Version und Versionsfenster kennt.
// Der CLI-Einstieg ruft oeffne() einmal vor jedem Befehl auf (außer einrichten, anlegen, migrieren, skill);
// kein Befehl prüft das Format selbst.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Eingecheckte Konfiguration des Brains im aktuellen Format, im Wurzelordner. */
export const KONFIGURATION = "brain-konfig.json";
/** Name der Konfiguration in Format 1 (nur zum Lesen im Versionsfenster und für die Migration). */
export const KONFIGURATION_FORMAT_1 = "wiki-konfig.json";
/** Aktuelle Format-Version: Die Engine schreibt nur in diesem Format. */
export const AKTUELLE_FORMAT_VERSION = 2;
/** Versionsfenster von zwei: aktuelle und vorherige Version sind lesbar (und migrierbar). */
export const AELTESTE_FORMAT_VERSION = Math.max(1, AKTUELLE_FORMAT_VERSION - 1);

export type Modus = "lesen" | "schreiben";

export type Brain = {
  wurzel: string;
  format: number;
  konfiguration: Record<string, unknown>;
  /** Name der Konfigurationsdatei dieses Brains (je nach Format verschieden). */
  datei: string;
};
/** Warum ein Brain abgelehnt wird: `art` ist maschinenlesbar, `grund` der Meldungstext für Menschen.
 * - kein-brain: keine Konfiguration im Wurzelordner
 * - konfiguration: Konfiguration unlesbar oder ohne gültige Format-Version
 * - fenster: Format-Version außerhalb des Versionsfensters (zu neu oder zu alt)
 * - migrieren: Format im Fenster, aber schreiben verlangt die aktuelle Version */
export type Ablehnung = { art: "kein-brain" | "konfiguration" | "fenster" | "migrieren"; grund: string };

/** Name der vorhandenen Konfigurationsdatei im Wurzelordner (aktuelles Format zuerst), sonst undefined. */
export function konfigurationsdatei(wurzel: string): string | undefined {
  return [KONFIGURATION, KONFIGURATION_FORMAT_1].find((name) => existsSync(join(wurzel, name)));
}

export function oeffne(wurzel: string, modus: Modus): Brain | Ablehnung {
  const name = konfigurationsdatei(wurzel);
  if (!name) {
    return {
      art: "kein-brain",
      grund: `Kein Brain: ${KONFIGURATION} fehlt in ${wurzel}. Ein Brain trägt seine Format-Version dort ({"format": ${AKTUELLE_FORMAT_VERSION}}).`,
    };
  }
  const datei = join(wurzel, name);
  let konfiguration: unknown;
  try {
    konfiguration = JSON.parse(readFileSync(datei, "utf8"));
  } catch (fehler) {
    return { art: "konfiguration", grund: `${name} ist kein gültiges JSON (${(fehler as Error).message}).` };
  }
  if (typeof konfiguration !== "object" || konfiguration === null || Array.isArray(konfiguration)) {
    return { art: "konfiguration", grund: `${name} muss ein JSON-Objekt sein.` };
  }
  const format = (konfiguration as Record<string, unknown>).format;
  if (typeof format !== "number" || !Number.isInteger(format) || format < 1) {
    return {
      art: "konfiguration",
      grund: `${name}: Feld "format" fehlt oder ist keine Format-Version (ganze Zahl ab 1).`,
    };
  }
  if (format > AKTUELLE_FORMAT_VERSION) {
    return {
      art: "fenster",
      grund: `Brain hat Format ${format}, diese Engine kennt höchstens Format ${AKTUELLE_FORMAT_VERSION}. Bitte eine neuere Engine verwenden.`,
    };
  }
  if (format < AELTESTE_FORMAT_VERSION) {
    return {
      art: "fenster",
      grund: `Brain hat Format ${format}, diese Engine liest Format ${AELTESTE_FORMAT_VERSION} bis ${AKTUELLE_FORMAT_VERSION}. Bitte eine ältere Engine verwenden.`,
    };
  }
  if (modus === "schreiben" && format < AKTUELLE_FORMAT_VERSION) {
    return {
      art: "migrieren",
      grund: `Brain hat Format ${format}, schreiben verlangt Format ${AKTUELLE_FORMAT_VERSION}: bitte migrieren.`,
    };
  }
  return { wurzel, format, konfiguration: konfiguration as Record<string, unknown>, datei: name };
}
