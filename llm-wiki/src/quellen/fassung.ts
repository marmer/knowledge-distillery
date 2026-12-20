// Lese-Seam (Spec #195, Ticket #197): die eine Nahtstelle, über die Fassungs-Bytes gelesen
// werden. Je Ablage der Fassung löst ein Adapter on-demand auf:
// - Kopie (ablage „kopie“ oder Feld fehlt): Bytes liegen bei der registrierten Datei in raw/.
// - Extern (ablage „referenz“/„inhalt“): Auflösung von extern:<name>/<kennung> über die lokalen
//   Einträge in .local/externe-quellen.txt, Lesen des Originals, Verifikation der Prüfsumme.
//   Fehlt das Original oder weicht die Prüfsumme ab → Abbruch mit dem Hinweis herkunft-nicht-aufloesbar.
// fassung.datei bleibt der stabile Identifikator der Fassung (Belege zeigen darauf), auch wenn
// die Bytes extern liegen und keine Kopie in raw/ existiert.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { absolut } from "../wurzel.ts";
import { EXTERNE_QUELLEN, ladeEintraege } from "./extern.ts";
import {
  type Fassung,
  type Quelle,
  type Register,
  ablageDer,
  externerName,
  externerOrt,
  istExtern,
  pruefsumme,
} from "./register.ts";

/** Ergebnis von liesFassung: die Bytes und woher sie kamen. */
export type FassungInhalt = {
  inhalt: Buffer;
  herkunft: "kopie" | "extern";
};

/**
 * Liest die Bytes der Fassung on-demand. Wirft Abbruch (mit Hinweis herkunft-nicht-aufloesbar,
 * wenn die Herkunft das Original nicht hergibt), wenn die Fassung nicht erreichbar ist.
 */
export function liesFassung(wurzel: string, register: Register, fassung: Fassung): FassungInhalt {
  const quelle = quelleDerFassung(register, fassung);
  // Das Register ist maßgeblich für die Ablage: zum übergebenen Stand den eigenen Eintrag nehmen.
  const eigene =
    quelle?.fassungen.find((f) => f.datei === fassung.datei && f.pruefsumme === fassung.pruefsumme) ?? fassung;
  return ablageDer(eigene) === "kopie" ? liesKopie(wurzel, eigene) : liesExtern(wurzel, quelle, eigene);
}

/** Ist die Fassung erreichbar (Kopie vorhanden bzw. externes Original lesbar und Prüfsumme passend)? */
export function istFassungErreichbar(wurzel: string, register: Register, fassung: Fassung): boolean {
  try {
    liesFassung(wurzel, register, fassung);
    return true;
  } catch (error) {
    if (error instanceof Abbruch) return false;
    throw error;
  }
}

/** Adapter Kopie: Bytes bei der registrierten Datei in raw/. */
function liesKopie(wurzel: string, fassung: Fassung): FassungInhalt {
  const datei = absolut(wurzel, fassung.datei);
  if (!existsSync(datei)) {
    throw new Abbruch(
      `Fassung ${fassung.datei} ist als Kopie abgelegt, die Datei fehlt aber in raw/ (Register und Belege bleiben gültig).`,
      1,
    );
  }
  return { inhalt: readFileSync(datei), herkunft: "kopie" };
}

/** Adapter Extern: Original über extern:<name>[/<kennung>] auflösen, lesen, Prüfsumme verifizieren. */
function liesExtern(wurzel: string, quelle: Quelle | undefined, fassung: Fassung): FassungInhalt {
  if (!quelle || !istExtern(quelle.pfad)) {
    throw new Abbruch(
      nichtAufloesbar(
        `Fassung ${fassung.datei} ist als Referenz erfasst, ihre Quelle hat aber kein extern:…-Original ` +
          `(Herkunft unbekannt). Original in ${EXTERNE_QUELLEN} eintragen und ./brain fassungen --extern --nur-zuordnen ausführen.`,
      ),
      1,
    );
  }
  const original = originalDerQuelle(wurzel, quelle);
  let inhalt: Buffer;
  try {
    inhalt = readFileSync(original);
  } catch {
    throw new Abbruch(
      nichtAufloesbar(`Original der Fassung ${fassung.datei} (Quelle „${quelle.id}“) ist nicht lesbar: ${original}.`),
      1,
    );
  }
  const summe = pruefsumme(inhalt);
  if (summe !== fassung.pruefsumme) {
    throw new Abbruch(
      nichtAufloesbar(
        `Prüfsumme der Fassung ${fassung.datei} weicht ab: erwartet ${fassung.pruefsumme.slice(0, 12)}…, ` +
          `das Original (Quelle „${quelle.id}“) liefert ${summe.slice(0, 12)}…. ` +
          `Das Original hat sich geändert; ./brain fassungen --extern erfasst den neuen Stand als eigene Fassung.`,
      ),
      1,
    );
  }
  return { inhalt, herkunft: "extern" };
}

/** Meldung für den Abbruch bei nicht auflösbarer Herkunft (bestehender Hinweis herkunft-nicht-aufloesbar). */
function nichtAufloesbar(meldung: string): string {
  return `Herkunft nicht auflösbar (Hinweis „herkunft-nicht-aufloesbar“): ${meldung}`;
}

/** Die Quelle, zu der die Fassung im Register gehört (an der Objekt-Identität oder an datei + Prüfsumme). */
function quelleDerFassung(register: Register, fassung: Fassung): Quelle | undefined {
  return register.quellen.find((q) =>
    q.fassungen.some((f) => f === fassung || (f.datei === fassung.datei && f.pruefsumme === fassung.pruefsumme)),
  );
}

/**
 * Echter Pfad des Originals einer externen Quelle: bei extern:<name> die eingetragene Datei,
 * bei extern:<name>/<kennung> die Datei im eingetragenen Ordner, deren relativer Pfad die
 * Kennung (erste 12 Stellen seiner Prüfsumme) ist — dieselbe Abbildung wie externeDateien().
 */
function originalDerQuelle(wurzel: string, quelle: Quelle): string {
  // istExtern(quelle.pfad) ist vor dem Aufruf geprüft, damit ist der Name nicht null.
  const name = externerName(quelle.pfad)!;
  const eintrag = ladeEintraege(wurzel).find((e) => e.name === name);
  if (!eintrag) {
    throw new Abbruch(
      nichtAufloesbar(
        `Quelle „${quelle.id}“ gehört zum Namen „${name}“, der auf diesem Rechner nicht in ${EXTERNE_QUELLEN} steht. ` +
          `Eintrag mit demselben Namen anlegen (Pfad dieses Rechners).`,
      ),
      1,
    );
  }
  if (quelle.pfad === externerOrt(name)) return eintrag.pfad;
  const kennung = quelle.pfad.slice(externerOrt(name).length + 1);
  if (!existsSync(eintrag.pfad) || !statSync(eintrag.pfad).isDirectory()) {
    throw new Abbruch(
      nichtAufloesbar(
        `Quelle „${quelle.id}“ (${quelle.pfad}): „${name}“ ist kein erreichbarer Ordner (${eintrag.pfad}).`,
      ),
      1,
    );
  }
  const gefunden = sucheInOrdner(eintrag.pfad, eintrag.pfad, kennung);
  if (!gefunden) {
    throw new Abbruch(
      nichtAufloesbar(
        `Quelle „${quelle.id}“ (${quelle.pfad}): keine Datei mit dieser Kennung im Ordner „${name}“ (${eintrag.pfad}).`,
      ),
      1,
    );
  }
  return gefunden;
}

/** Rekursive Suche nach der Datei, deren relativer Pfad ab `wurzelOrdner` die Kennung (hash12) hat. */
function sucheInOrdner(wurzelOrdner: string, ordner: string, kennung: string): string | undefined {
  for (const e of readdirSync(ordner, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name.startsWith("~$")) continue;
    const voll = join(ordner, e.name);
    if (e.isDirectory()) {
      const treffer = sucheInOrdner(wurzelOrdner, voll, kennung);
      if (treffer) return treffer;
    } else if (e.isFile()) {
      const rel = relative(wurzelOrdner, voll).split(sep).join("/");
      if (pruefsumme(rel).slice(0, 12) === kennung) return voll;
    }
  }
  return undefined;
}
