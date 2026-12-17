// Adapter für MOBI und AZW3 (Kindle-Formate): Die Fassung bleibt die Originaldatei; ein Hilfswerkzeug im
// Werkzeug-Image (Python-Paket `mobi`, ADR 0012) wandelt sie in einem temporären Ordner in ein EPUB, aus dem der
// EPUB-Adapter Auszug und Kopfzeilen erzeugt (gleiche Kapitelstellen und Metadaten). Die Umwandlung ist
// Zwischenstand: Sie liegt nie neben der Fassung; der Cache ist der Auszug selbst (je Fassung und Adapter-Version).
// Die Engine entfernt kein DRM: geschützte oder kaputte Dateien enden mit Exit-Code 3, nichts wird angelegt.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Abbruch } from "../../abbruch.ts";
import type { Adapter } from "../adapter.ts";
import { epub } from "./epub.ts";
import { umwandlungsFehler } from "./kindle-fehler.ts";

const ausfuehren = promisify(execFile);

/** Python des Hilfswerkzeugs im Werkzeug-Image (Dockerfile, venv mit `mobi`). */
const PYTHON = "/opt/mobi/bin/python";
const SKRIPT = fileURLToPath(new URL("./kindle-zu-epub.py", import.meta.url));
const FRIST_MS = 120_000;

/** Eigene Änderungen der Umwandlung erhöhen diese Zahl; Änderungen am EPUB-Adapter wirken über `epub.version`. */
const UMWANDLUNG_VERSION = 1;

/** Umwandlungen je Inhalt (Auszug und Kopfzeilen bekommen denselben Buffer): einmal pro Auszugslauf. */
const umwandlungen = new WeakMap<Buffer, Promise<Buffer>>();

function zuEpub(inhalt: Buffer, format: string): Promise<Buffer> {
  let umwandlung = umwandlungen.get(inhalt);
  if (!umwandlung) {
    umwandlung = wandleUm(inhalt, format);
    umwandlungen.set(inhalt, umwandlung);
  }
  return umwandlung;
}

async function wandleUm(inhalt: Buffer, format: string): Promise<Buffer> {
  const ordner = await mkdtemp(join(tmpdir(), "brain-kindle-"));
  try {
    const eingabe = join(ordner, "buch.bin");
    const ziel = join(ordner, "buch.epub");
    await writeFile(eingabe, inhalt);
    try {
      await ausfuehren(PYTHON, ["-I", SKRIPT, eingabe, ziel], {
        timeout: FRIST_MS,
        env: { PATH: process.env.PATH, TMPDIR: ordner, LOGURU_AUTOINIT: "False" },
      });
    } catch (fehler) {
      throw umwandlungsFehler(fehler as NodeJS.ErrnoException & { code?: number | string; stderr?: string }, format);
    }
    return await readFile(ziel);
  } finally {
    await rm(ordner, { recursive: true, force: true });
  }
}

/** Fehler des EPUB-Adapters auf der umgewandelten Datei benennen das Format der Fassung. */
async function alsFormat<T>(format: string, lauf: () => Promise<T>): Promise<T> {
  try {
    return await lauf();
  } catch (fehler) {
    if (fehler instanceof Abbruch) {
      throw new Abbruch(fehler.message.replace(/^EPUB-Datei/, `${format}-Datei`), fehler.code);
    }
    throw fehler;
  }
}

function kindle(name: string, endungen: string[]): Adapter {
  const format = name.toUpperCase();
  return {
    name,
    version: epub.version * 1000 + UMWANDLUNG_VERSION,
    endungen,
    auszug: async (inhalt, fassung) =>
      alsFormat(format, async () => epub.auszug(await zuEpub(inhalt, format), fassung)),
    kopfzeilen: async (inhalt) =>
      alsFormat(format, async () => (await epub.kopfzeilen?.(await zuEpub(inhalt, format))) ?? []),
  };
}

export const mobi: Adapter = kindle("mobi", [".mobi"]);
export const azw3: Adapter = kindle("azw3", [".azw3"]);
