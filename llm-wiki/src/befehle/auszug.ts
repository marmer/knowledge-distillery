// ./brain auszug <fassung|quelle>: Markdown-Auszug mit Stellenmarken, einmal je Fassung erzeugt.
// Gibt den Pfad des Auszugs aus (relativ zur Wurzel).
// Für große Quellen (abschnittsweise lesen): `--stellen` gibt die Stellenliste mit der Größe je Stelle
// als JSON aus, `--stelle <stelle>` nur den Text einer Stelle samt Unterstellen und ihren Marken
// (mit `--ohne-unterstellen` nur der eigene Text der Stelle bis zur nächsten Marke).
import { readFileSync } from "node:fs";
import { Abbruch } from "../abbruch.ts";
import { absolut } from "../wurzel.ts";
import { aehnlichMeldung, aehnliche } from "../auszug/aehnlich.ts";
import { erzeugeAuszug } from "../auszug/erzeugen.ts";
import { bildlastigOffen } from "../auszug/bildlastig.ts";
import { markeVon, stelleMitUnterstellen, stelleOhneUnterstellen, zerlege } from "../auszug/stellen.ts";
import { type Fassung, type Quelle, fassungZuDatei, ladeRegister, letzteFassung } from "../quellen/register.ts";

const AUFRUF = "Aufruf: ./brain auszug <fassung|quelle> [--stellen | --stelle <stelle> [--ohne-unterstellen]]";

type Aufruf = { angabe: string; schalter?: string; stelle?: string; ohneUnter: boolean };

/** Prüft die Argumente: `<fassung>`, dazu `--stellen` oder `--stelle <stelle> [--ohne-unterstellen]`. */
function liesAufruf(argumente: string[]): Aufruf {
  const [angabe, schalter, stelle, ...rest] = argumente;
  const ohneUnter = schalter === "--stelle" && rest.length === 1 && rest[0] === "--ohne-unterstellen";
  const restOk = rest.length === 0 || ohneUnter;
  const schalterOk =
    schalter === undefined ||
    (schalter === "--stellen" && stelle === undefined) ||
    (schalter === "--stelle" && !!stelle);
  if (angabe === undefined || !restOk || !schalterOk) throw new Abbruch(AUFRUF);
  return { angabe, schalter, stelle, ohneUnter };
}

export async function auszug(wurzel: string, argumente: string[]): Promise<number> {
  const { angabe, schalter, stelle, ohneUnter } = liesAufruf(argumente);
  const { quelle, fassung } = finde(wurzel, angabe);

  const ziel = await erzeugeAuszug(wurzel, quelle.id, fassung.datei);
  const bildlastig = await bildlastigOffen(wurzel, fassung);
  const text = readFileSync(absolut(wurzel, ziel), "utf8");
  const aehnlich = await aehnliche(wurzel, quelle, text);
  const melde = () => {
    if (bildlastig) console.error(bildlastig.meldung);
    for (const t of aehnlich) console.error(aehnlichMeldung(t));
  };
  if (schalter === "--stellen") {
    const stellen = zerlege(text).map((s) => ({ stelle: s.kennung, titel: s.titel, zeichen: s.text.trim().length }));
    console.log(
      JSON.stringify(
        {
          auszug: ziel,
          zeichen: text.length,
          stellen,
          ...(bildlastig ? { bildlastig: bildlastig.nummern.map((n) => `${bildlastig.art} ${n}`) } : {}),
          ...(aehnlich.length ? { aehnlich } : {}),
        },
        null,
        2,
      ),
    );
    melde();
    return 0;
  }
  if (schalter === "--stelle" && stelle) {
    const auswahl = (ohneUnter ? stelleOhneUnterstellen : stelleMitUnterstellen)(zerlege(text), stelle);
    if (!auswahl) {
      throw new Abbruch(
        `Stelle „${stelle}“ fehlt im Auszug ${ziel}. Vorhandene Stellen: ./brain auszug ${angabe} --stellen`,
      );
    }
    console.log(
      auswahl
        .map((s) => `${markeVon(s)}\n${s.text}`)
        .join("")
        .trimEnd(),
    );
    return 0;
  }
  console.log(ziel);
  melde();
  if (!hatText(text)) {
    console.error(
      `Der Auszug enthält keinen Text außer Überschriften (${fassung.datei}); vermutlich eine leere Vorlage. ` +
        "Quelle überspringen und im Log vermerken.",
    );
    return 4;
  }
  return 0;
}

/** Kopfkommentar (`<!-- … -->`) als ganze Zeile, ohne Regex: Anfang und Ende prüfen, mindestens `<!---->` lang. */
function istKopfkommentar(zeile: string): boolean {
  const t = zeile.trim();
  return t.length >= "<!---->".length && t.startsWith("<!--") && t.endsWith("-->");
}

/** Leere Zeile, Stellenmarke `[Stelle: …]` oder Überschrift (1 bis 6 `#` und ein Leerzeichen). */
function istLeerOderMarkeOderUeberschrift(zeile: string): boolean {
  const t = zeile.trim();
  return t === "" || (t.startsWith("[Stelle: ") && t.endsWith("]")) || /^#{1,6}\s/.test(t);
}

/** Gibt es Text außer Kopfkommentar, Stellenmarken und Überschriften? */
function hatText(auszug: string): boolean {
  return auszug
    .split("\n")
    .some(
      (zeile) => !(istKopfkommentar(zeile) || istLeerOderMarkeOderUeberschrift(zeile)) && /[\p{L}\p{N}]/u.test(zeile),
    );
}

/** Akzeptiert den Pfad einer Fassung oder die Kennung einer Quelle (dann die neueste Fassung). */
export function finde(wurzel: string, angabe: string): { quelle: Quelle; fassung: Fassung } {
  const register = ladeRegister(wurzel);
  // Quelle und Fassungs-Datei sind disjoint (eine id hat keinen „/“, eine datei schon) — die Reihenfolge der Prüfung ist egal.
  const quelle = register.quellen.find((q) => q.id === angabe);
  if (quelle) {
    const fassung = letzteFassung(quelle);
    if (fassung) return { quelle, fassung };
  }
  const gefunden = fassungZuDatei(register, angabe);
  if (gefunden) return gefunden;
  throw new Abbruch(`Unbekannte Fassung oder Quelle: ${angabe}. Zuerst ./brain fassungen aufrufen.`);
}
