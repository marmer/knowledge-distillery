// Erzeugt den Auszug einer Fassung einmal und liest ihn danach aus dem Ablageort.
// Der Cache gilt je Fassung und Adapter-Version: Der Kopf des Auszugs nennt Adapter und
// Version; passt eine der beiden nicht, wird der Auszug neu erzeugt.
// Genutzt von `./brain auszug` und von den Belegregeln in `./brain pruefen`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { adapterFuer, hinweisFuer, transkriptionsDatei } from "./adapter.ts";
import { liesFassung } from "../quellen/fassung.ts";
import { fassungZuDatei, ladeRegister } from "../quellen/register.ts";
import { excelZeilen } from "../wiki/excel-zeilen.ts";
import { ladeSeiten } from "../wiki/seiten.ts";
import { AUSZUEGE, absolut } from "../wurzel.ts";

/**
 * Erzeugt bei Bedarf den Auszug der Fassung `datei` von Quelle `quelle`; liefert seinen Pfad relativ zur Wurzel.
 * `excelZeilen`: Grenze der Ziel-Seite, schon bekannt (z. B. aus einem Prüflauf); sonst wird sie hier gelesen.
 */
export async function erzeugeAuszug(
  wurzel: string,
  quelle: string,
  datei: string,
  excelZeilenWert?: number,
): Promise<string> {
  const endung = extname(datei).toLowerCase();
  const adapter = adapterFuer(endung);
  if (!adapter) {
    throw new Abbruch(
      `Kein Adapter für Dateityp ${endung || "(ohne Endung)"} (Fassung ${datei}). ` +
        (hinweisFuer(endung) ?? "Ein Adapter für diesen Typ fehlt noch; bitte als Befund in der Retro festhalten."),
      3,
    );
  }

  const ziel = `${AUSZUEGE}/${quelle}/${basename(datei, extname(datei))}.md`;
  const kopf = `<!-- Auszug: quelle=${quelle} fassung=${datei} adapter=${adapter.name} v${adapter.version} -->`;
  if (
    adapter.transkription ||
    adapter.transkriptionJeStelle ||
    adapter.zielAbhaengig ||
    !cacheAktuell(wurzel, ziel, kopf)
  ) {
    const ablage = transkriptionsDatei(datei);
    const transkription = existsSync(absolut(wurzel, ablage)) ? readFileSync(absolut(wurzel, ablage), "utf8") : null;
    // Fassungs-Bytes nur über den Lese-Seam (Kopie aus raw/ oder externes Original, Spec #195):
    const register = ladeRegister(wurzel);
    const gefunden = fassungZuDatei(register, datei);
    const fassung = gefunden?.quelle.id === quelle ? gefunden.fassung : undefined;
    if (!fassung)
      throw new Abbruch(`Unbekannte Fassung: ${datei} (Quelle ${quelle}). Zuerst ./brain fassungen aufrufen.`);
    const rohdaten = liesFassung(wurzel, register, fassung).inhalt;
    const text = await adapter.auszug(rohdaten, {
      datei,
      transkriptionsDatei: ablage,
      transkription,
      excelZeilen: excelZeilenWert ?? excelZeilen(ladeSeiten(wurzel)),
    });
    const zusatz = (await adapter.kopfzeilen?.(rohdaten)) ?? [];
    mkdirSync(absolut(wurzel, `${AUSZUEGE}/${quelle}`), { recursive: true });
    writeFileSync(absolut(wurzel, ziel), `${[kopf, ...zusatz].join("\n")}\n\n${text}`);
  }
  return ziel;
}

/** Gilt der gespeicherte Auszug als Cache für diese Fassung und diesen Adapter (Name und Version)? */
function cacheAktuell(wurzel: string, ziel: string, kopf: string): boolean {
  const pfad = absolut(wurzel, ziel);
  return existsSync(pfad) && readFileSync(pfad, "utf8").startsWith(`${kopf}\n`);
}
