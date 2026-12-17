// Adapter je Dateityp (interne Nahtstelle von `./brain auszug`).
// Neuer Dateityp = neue Datei unter adapter/ und ein Eintrag in ADAPTER; sonst ändert sich nichts.
import { bild } from "./adapter/bild.ts";
import { doc } from "./adapter/doc.ts";
import { docx } from "./adapter/docx.ts";
import { epub } from "./adapter/epub.ts";
import { azw3, mobi } from "./adapter/kindle.ts";
import { markdown } from "./adapter/markdown.ts";
import { msg } from "./adapter/msg.ts";
import { pdf } from "./adapter/pdf.ts";
import { pptx } from "./adapter/pptx.ts";
import { xlsx } from "./adapter/xlsx.ts";
import { formatiereStellenangabe } from "./stellenangabe.ts";

export type Adapter = {
  /** Kurzname, steht im Kopf des Auszugs */
  name: string;
  /**
   * Adapter-Version, steht im Kopf des Auszugs. Der Cache gilt je Fassung und Adapter-Version:
   * Ändert sich die Extraktionslogik, Version erhöhen, damit alte Auszüge neu erzeugt werden.
   */
  version: number;
  /** Dateiendungen in Kleinbuchstaben, mit Punkt */
  endungen: string[];
  /**
   * Erzeugt aus dem Inhalt einer Fassung Markdown mit Stellenmarken.
   * Jede Stelle beginnt mit einer eigenen Zeile `[Stelle: <Art> <Nummer>[ – <Titel>]]`,
   * z. B. `[Stelle: Abschnitt 1.2 – Termine]` oder `[Stelle: Seite 3]`.
   */
  auszug(inhalt: Buffer, fassung: FassungImAuszug): string | Promise<string>;
  /**
   * Zusätzliche Kopfzeilen des Auszugs (HTML-Kommentare, z. B. `<!-- Titel: … -->`), direkt unter der Kopfzeile
   * mit Adapter und Version, z. B. Titel und Autor eines E-Books. Fehler wie bei `auszug`.
   */
  kopfzeilen?(inhalt: Buffer): Promise<string[]>;
  /**
   * Der Text stammt aus einer Transkription des Agenten (z. B. Fotos), abgelegt neben der Fassung.
   * Der Auszug wird dann bei jedem Aufruf neu erzeugt, damit eine neue Transkription sofort gilt.
   */
  transkription?: boolean;
  /**
   * Die Transkription des Agenten ist je Folie oder Seite abgelegt (Marken `[Stelle: <Art> <Nummer>]`);
   * der Wert ist die Art. Der Auszug wird bei jedem Aufruf neu erzeugt.
   */
  transkriptionJeStelle?: "Folie" | "Seite";
  /** Nummern der Folien oder Seiten, die vor allem aus Bildern bestehen (Hinweis `bildlastig`). */
  bildlastig?(inhalt: Buffer): Promise<number[]>;
  /** Der Auszug hängt von der Ziel-Seite ab (z. B. Grenze für Zeilenbereiche) und wird bei jedem Aufruf neu erzeugt. */
  zielAbhaengig?: boolean;
};

/** Was ein Adapter über die Fassung wissen darf, außer ihrem Inhalt. */
export type FassungImAuszug = {
  /** Pfad der Fassung relativ zur Wurzel */
  datei: string;
  /** Ablageort der Transkription relativ zur Wurzel (nur für Adapter mit `transkription`) */
  transkriptionsDatei: string;
  /** Inhalt der Transkription oder null, wenn es (noch) keine gibt */
  transkription: string | null;
  /** Grenze für „großes Blatt“ bei Excel: belegte Zeilen je Stelle (Ziel-Seite, Feld excelZeilen) */
  excelZeilen: number;
};

/** Ablageort der Transkription einer Fassung: neben ihr, `<prüfsumme12>.transkription.md` (versioniert). */
export function transkriptionsDatei(fassung: string): string {
  return fassung.replace(/\.[^./]*$/, "") + ".transkription.md";
}

const ADAPTER: Adapter[] = [markdown, docx, doc, xlsx, bild, pdf, pptx, msg, epub, mobi, azw3];

/** Bekannte Typen ohne Adapter, mit einem Hinweis, wie die Quelle trotzdem lesbar wird. */
const HINWEISE: Record<string, string> = {
  ".ppt":
    "Altes PowerPoint-Format (PowerPoint 97–2003) wird nicht unterstützt: die Datei in PowerPoint als .pptx speichern und diese Fassung ingestieren.",
  ".heic":
    "HEIC-Fotos kann nicht jeder Agent ansehen: das Foto als .jpg exportieren (z. B. in der Foto-App) und diese Fassung ingestieren.",
};

export function hinweisFuer(endung: string): string | undefined {
  return HINWEISE[endung.toLowerCase()];
}

export function adapterFuer(endung: string): Adapter | undefined {
  return ADAPTER.find((a) => a.endungen.includes(endung.toLowerCase()));
}

/** Formatiert eine Stellenmarke einheitlich für alle Adapter. */
export function stellenmarke(art: string, nummer: string, titel?: string): string {
  const kennung = `${art} ${nummer}`;
  return `[Stelle: ${formatiereStellenangabe({ kennung, titel })}]`;
}
