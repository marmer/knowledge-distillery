// Gemeinsame Form von ./brain pruefen und ./brain hinweise: Seiten laden, alle Auswertungen
// anwenden, auf die angegebenen Seiten einschränken und die Funde als JSON-Liste ausgeben.
// Mit --geaendert nur auf Seiten, die sich seit dem letzten Commit geändert haben (oder neu sind).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { neuerLaufspeicher } from "../auszug/stellen.ts";
import { CONTENT, absolut } from "../wurzel.ts";
import type { Befund, Wiki } from "../pruefen/regel.ts";
import { excelZeilen } from "./excel-zeilen.ts";
import { ladeSeiten, type Seite } from "./seiten.ts";
import { verweiseDerSeite } from "./verweise.ts";

export type Auswertung = (wiki: Wiki) => Befund[] | Promise<Befund[]>;

const AUSGESCHLOSSEN = new Set([".git", ".brain", "node_modules"]);
/** Schema-Version des Puffers: nur exakt diese Version wird gelesen, alles andere gilt als ungültig. */
const PUFFER_VERSION = 2;
const PUFFER_DATEI = "werte-aus-puffer.json";

/** Alle Dateien des Brains rekursiv außer .git/.brain/node_modules. */
function sammleDateien(ordner: string): string[] {
  if (!existsSync(ordner)) return [];
  return readdirSync(ordner).flatMap((name) => {
    if (AUSGESCHLOSSEN.has(name)) return [];
    const pfad = join(ordner, name);
    return lstatSync(pfad).isDirectory() ? sammleDateien(pfad) : [pfad];
  });
}

function hashBeitrag(hash: ReturnType<typeof createHash>, wurzel: string, pfad: string): void {
  hash.update(relative(wurzel, pfad));
  // Kaputte Softlinks würden readFileSync werfen; der Linkziel-Text genügt als Hashbeitrag.
  const info = lstatSync(pfad);
  hash.update(info.isSymbolicLink() ? readlinkSync(pfad) : readFileSync(pfad));
}

/** Hash über alle Brain-Dateien außer den content-Seiten (deren .md-Dateien werden einzeln gehasht). */
function nebenHash(wurzel: string, seitenPfade: Set<string>): string {
  const hash = createHash("sha256");
  for (const pfad of sammleDateien(wurzel).sort((a, b) => a.localeCompare(b))) {
    if (seitenPfade.has(relative(wurzel, pfad))) continue;
    hashBeitrag(hash, wurzel, pfad);
  }
  return hash.digest("hex");
}

/** Hash einer einzelnen Seite über Pfad und Inhalt; kippt bei jeder Änderung der Datei. */
function seitenHash(wurzel: string, datei: string): string {
  const hash = createHash("sha256");
  hash.update(datei);
  hashBeitrag(hash, wurzel, absolut(wurzel, datei));
  return hash.digest("hex");
}

/** Gepufferte Befunde einer Seite: je Auswertung die Funde mit dieser Seite als datei. */
type SeitenEintrag = { hash: string; verweise: string[]; auswertungen: Befund[][] };
/**
 * Gepufferter Lauf eines Befehls: Befunde pro Seite plus die Funde ohne Seite (z. B. raw/-Pfade).
 * `schluessel` hält je Auswertung die datei-Reihenfolge der Funde, damit sich die Originalsortierung
 * aus den seitenweisen Funden exakt rekonstruieren lässt.
 */
type LaufPuffer = {
  seiten: Record<string, SeitenEintrag>;
  uebrige: Record<string, Befund[][]>;
  schluessel: string[][];
};

type Puffer = { version: number; nebenHash: string; laeufe: Record<string, LaufPuffer> };

function ladePuffer(wurzel: string): Puffer | null {
  const pfad = join(wurzel, ".brain", PUFFER_DATEI);
  if (!existsSync(pfad)) return null;
  try {
    const puffer = JSON.parse(readFileSync(pfad, "utf8")) as Puffer;
    // Kaputte Datei oder abweichende Schema-Version: gilt als ungültig und wird neu aufgebaut.
    if (puffer?.version !== PUFFER_VERSION || typeof puffer.laeufe !== "object" || puffer.laeufe === null) {
      return null;
    }
    return puffer;
  } catch {
    return null;
  }
}

function speicherePuffer(wurzel: string, puffer: Puffer): void {
  const ordner = join(wurzel, ".brain");
  mkdirSync(ordner, { recursive: true });
  writeFileSync(join(ordner, PUFFER_DATEI), JSON.stringify(puffer));
}

function git(wurzel: string, argumente: string[]): { code: number; ausgabe: string[] } {
  const r = spawnSync("git", ["-C", wurzel, ...argumente], { encoding: "utf8" });
  return { code: r.status ?? -1, ausgabe: (r.stdout ?? "").split("\0").filter(Boolean) };
}

/** Dateien unter content/, die seit dem letzten Commit geändert (auch nur vorgemerkt) oder neu sind. */
function geaenderteDateien(wurzel: string): Set<string> {
  if (git(wurzel, ["rev-parse", "--git-dir"]).code !== 0) {
    throw new Abbruch("--geaendert braucht ein Git-Repository (git init, mindestens ein Commit).");
  }
  const ziel = ["--", CONTENT];
  const seitHead = git(wurzel, ["diff", "--name-only", "-z", "--relative", "HEAD", ...ziel]);
  const neu = git(wurzel, ["ls-files", "-z", "--others", "--exclude-standard", ...ziel]);
  // Ohne Commit gibt es keinen Vergleich: dann gelten alle Dateien als neu.
  const alle = seitHead.code === 0 ? [] : git(wurzel, ["ls-files", "-z", "--cached", ...ziel]).ausgabe;
  return new Set([...seitHead.ausgabe, ...neu.ausgabe, ...alle]);
}

/** Ausgehende Seiten-Verweise je Datei; für geänderte/gelöschte Seiten kommen die zuletzt gepufferten dazu. */
function verweisKarte(
  wurzel: string,
  alleSeiten: Seite[],
  geaendert: Set<string>,
  altLauf?: LaufPuffer,
): Map<string, Set<string>> {
  const karte = new Map<string, Set<string>>();
  const hinzufuegen = (quelle: string, ziel: string) => {
    if (quelle === ziel) return;
    const ziele = karte.get(quelle) ?? new Set<string>();
    ziele.add(ziel);
    karte.set(quelle, ziele);
  };
  for (const seite of alleSeiten) {
    for (const v of verweiseDerSeite(wurzel, seite)) if (v.art === "seite") hinzufuegen(seite.datei, v.datei);
  }
  // Eine geänderte Seite kann Verweise entfernt haben, eine gelöschte existiert gar nicht mehr:
  // Ihre zuletzt gepufferten Verweise müssen als Nachbarn trotzdem neu gerechnet werden (z. B. verwaist).
  for (const g of geaendert) for (const z of altLauf?.seiten[g]?.verweise ?? []) hinzufuegen(g, z);
  return karte;
}

/**
 * Seiten, deren Funde sich geändert haben könnten: die geänderten Seiten selbst, die Seiten, die auf
 * sie verweisen, und die Seiten, auf die sie (aktuell oder zuletzt gepuffert) verweisen.
 */
function betroffeneSeiten(geaendert: Set<string>, karte: Map<string, Set<string>>): Set<string> {
  const betroffen = new Set(geaendert);
  for (const [datei, ziele] of karte) {
    if (betroffen.has(datei)) continue;
    for (const z of ziele)
      if (geaendert.has(z)) {
        betroffen.add(datei);
        break;
      }
  }
  for (const g of geaendert) for (const z of karte.get(g) ?? []) betroffen.add(z);
  return betroffen;
}

/** Teilt frisch gerechnete Funde je Auswertung auf Seiten- und Nicht-Seiten-Töpfe auf. */
function verteileAufSeiten(
  alleSeiten: Seite[],
  hashes: Map<string, string>,
  karte: Map<string, Set<string>>,
  proAuswertung: Befund[][],
): LaufPuffer {
  const seitenSet = new Set(alleSeiten.map((s) => s.datei));
  const seiten: Record<string, SeitenEintrag> = {};
  const uebrige: Record<string, Befund[][]> = {};
  const frischeEintrag = (datei: string): SeitenEintrag =>
    (seiten[datei] ??= { hash: "", verweise: [], auswertungen: proAuswertung.map(() => []) });
  const schluessel = proAuswertung.map((funde, i) =>
    funde.map((f) => {
      if (seitenSet.has(f.datei)) frischeEintrag(f.datei).auswertungen[i].push(f);
      else {
        if (!uebrige[f.datei]) uebrige[f.datei] = proAuswertung.map(() => []);
        uebrige[f.datei][i].push(f);
      }
      return f.datei;
    }),
  );
  for (const s of alleSeiten) {
    const eintrag = frischeEintrag(s.datei);
    eintrag.hash = hashes.get(s.datei)!;
    eintrag.verweise = [...(karte.get(s.datei) ?? [])].sort((a, b) => a.localeCompare(b));
  }
  return { seiten, uebrige, schluessel };
}

/** Rekonstruiert die Funde eines Laufs aus den Töpfen; null, wenn die Struktur nicht zur Auswertung passt. */
function fuendeAusLauf(lauf: LaufPuffer, auswertungZahl: number): Befund[] | null {
  if (!Array.isArray(lauf.schluessel) || lauf.schluessel.length !== auswertungZahl) return null;
  const funde: Befund[] = [];
  for (let i = 0; i < auswertungZahl; i++) {
    // schluessel[i] nennt je Befund seinen Topf; ein Cursor je Topf stellt die Originalsortierung wieder her.
    const cursor = new Map<string, number>();
    for (const schluessel of lauf.schluessel[i]) {
      const topf = lauf.seiten[schluessel]?.auswertungen[i] ?? lauf.uebrige[schluessel]?.[i];
      if (!topf) return null;
      const stelle = cursor.get(schluessel) ?? 0;
      if (stelle >= topf.length) return null;
      funde.push(topf[stelle]);
      cursor.set(schluessel, stelle + 1);
    }
  }
  return funde;
}

/**
 * Vollauf über alle Seiten mit seitenweisem Puffer (Ticket #183): Befunde pro (Befehl, Auswertung, Seite)
 * in `.brain/werte-aus-puffer.json`. Nur Seiten, deren Datei sich geändert hat, plus Seiten mit Verweis
 * darauf werden neu gerechnet; alle übrigen liefern ihre gepufferten Befunde.
 */
async function vollaufGepuffert(
  wurzel: string,
  wiki: Wiki,
  alleSeiten: Seite[],
  auswertungen: Auswertung[],
  pufferName: string,
): Promise<Befund[]> {
  const hashes = new Map(alleSeiten.map((s) => [s.datei, seitenHash(wurzel, s.datei)]));
  const neben = nebenHash(wurzel, new Set(hashes.keys()));
  const puffer = ladePuffer(wurzel);
  const altLauf = puffer && puffer.nebenHash === neben ? puffer.laeufe[pufferName] : undefined;
  const altSeiten = altLauf?.seiten ?? {};
  const seitenSet = new Set(hashes.keys());
  const gueltig = (datei: string): boolean => {
    const eintrag = altSeiten[datei];
    return !!eintrag && eintrag.hash === hashes.get(datei) && eintrag.auswertungen.length === auswertungen.length;
  };
  // Geändert: Seite ohne gültigen Puffer-Eintrag (neu, Inhalt anders, Schema der Auswertungen anders)
  // oder Seite aus dem Puffer, die es nicht mehr gibt (gelöscht).
  const geaenderteSeiten = new Set([
    ...alleSeiten.map((s) => s.datei).filter((d) => !gueltig(d)),
    ...Object.keys(altSeiten).filter((d) => !seitenSet.has(d)),
  ]);
  const karte = verweisKarte(wurzel, alleSeiten, geaenderteSeiten, altLauf);
  const betroffen = betroffeneSeiten(geaenderteSeiten, karte);
  const ausPuffer = betroffen.size === 0 && altLauf ? fuendeAusLauf(altLauf, auswertungen.length) : null;
  if (ausPuffer) {
    // Nichts geändert: gar kein Regel-Rechnen, alles kommt aus dem Puffer.
    return ausPuffer;
  }
  const proAuswertung = await Promise.all(auswertungen.map(async (a) => a(wiki)));
  const neu = verteileAufSeiten(alleSeiten, hashes, karte, proAuswertung);
  // Unbetroffene Seiten behalten ihre gepufferten Befunde.
  for (const s of alleSeiten) if (!betroffen.has(s.datei) && gueltig(s.datei)) neu.seiten[s.datei] = altSeiten[s.datei];
  const funde = fuendeAusLauf(neu, auswertungen.length) ?? proAuswertung.flat();
  speicherePuffer(wurzel, {
    version: PUFFER_VERSION,
    nebenHash: neben,
    laeufe: { ...(puffer?.laeufe ?? {}), [pufferName]: neu },
  });
  return funde;
}

/** Gibt die Funde aus (JSON) und liefert sie zurück; `argumente`: Seiten oder --geaendert, leer = alle Seiten. */
export async function werteAus(
  wurzel: string,
  argumente: string[],
  auswertungen: Auswertung[],
  pufferName?: string,
): Promise<Befund[]> {
  const optionen = argumente.filter((a) => a.startsWith("--"));
  const unbekannt = optionen.filter((o) => o !== "--geaendert");
  if (unbekannt.length > 0) throw new Abbruch(`Unbekannte Option: ${unbekannt.join(" ")}`);
  const seiten = argumente.filter((a) => !a.startsWith("--"));
  const geaendert = optionen.length > 0;
  if (geaendert && seiten.length > 0) throw new Abbruch("--geaendert lässt sich nicht mit Seitenangaben verbinden.");

  const alleSeiten = ladeSeiten(wurzel);
  // Ein Lauf: Auszüge und Klartext gelten nur für diese Auswertung (kein Zwischenspeicher über Läufe hinweg).
  const wiki: Wiki = { wurzel, seiten: alleSeiten, lauf: neuerLaufspeicher(wurzel, excelZeilen(alleSeiten)) };
  const auswahl = geaendert ? geaenderteDateien(wurzel) : new Set(seiten.map((a) => a.replace(/^\.\//, "")));
  const alle = !geaendert && auswahl.size === 0;
  // Bei Seitenauswahl/--geaendert nie cachen.
  const funde =
    alle && pufferName
      ? await vollaufGepuffert(wurzel, wiki, alleSeiten, auswertungen, pufferName)
      : (await Promise.all(auswertungen.map(async (a) => a(wiki)))).flat().filter((f) => alle || auswahl.has(f.datei));
  console.log(JSON.stringify(funde, null, 2));
  return funde;
}
