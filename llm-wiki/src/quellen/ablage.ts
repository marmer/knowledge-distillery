// Schreib-Seam (Spec #195, Ticket #198): die eine Nahtstelle, über die eine neue Fassung
// abgelegt wird. Je Ablage-Modus schreibt ein Adapter:
// - referenz (Default bei Quelle mit extern:…-Pfad): keine Bytes ins Repo; das Register hält
//   Prüfsumme + stabilen Datei-Identifikator, die Bytes bleiben am externen Original (Lese-Seam).
// - kopie: Bytes wie bisher nach raw/fassungen/<id>/<hash12>.<ext>.
// - inhalt: nur Prüfsumme (des Originals) + extrahierter Inhalt als Markdown in raw/.
// Der Modus pro externer Quelle steht im lokalen Eintrag in .local/externe-quellen.txt
// (ablage:<modus>), ein CLI-Override pro Lauf überschreibt ihn. fassung.datei bleibt der stabile
// Identifikator (Belege zeigen darauf), auch wenn keine Kopie in raw/ existiert.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, extname } from "node:path";
import { Abbruch } from "../abbruch.ts";
import { adapterFuer, transkriptionsDatei } from "../auszug/adapter.ts";
import { EXCEL_ZEILEN_STANDARD } from "../wiki/excel-zeilen.ts";
import { FASSUNGEN, absolut } from "../wurzel.ts";
import { ladeEintraege } from "./extern.ts";
import { liesFassung } from "./fassung.ts";
import {
  type Ablage,
  type Fassung,
  type Quelle,
  type Register,
  ablageDer,
  externerName,
  istExtern,
  letzteFassung,
  pruefsumme,
  speichereRegister,
} from "./register.ts";

/**
 * Legt `inhalt` als neue Fassung der Quelle ab und hängt sie im Register ein. `modus` ist der
 * gewählte Ablage-Modus; ohne ihn gilt standardModus (referenz bei extern:…, sonst kopie).
 * `endung` ist die Dateendung der Quelle (bei extern:… steht sie nicht am Register-Pfad).
 * Asynchron, weil der Modus „inhalt“ den Inhalt über den Auszug-Adapter extrahiert.
 */
export async function legeFassungAb(
  wurzel: string,
  register: Register,
  quelle: Quelle,
  inhalt: Buffer,
  modus?: Ablage,
  endung?: string,
): Promise<Fassung> {
  if (!register.quellen.includes(quelle)) register.quellen.push(quelle);
  const ablage = modus ?? standardModus(wurzel, quelle.pfad);
  if (ablage !== "kopie" && !istExtern(quelle.pfad)) {
    throw new Abbruch(
      `Ablage „${ablage}“ für Quelle „${quelle.id}“ (${quelle.pfad}) nicht möglich: Ohne extern:…-Original ` +
        `lägen außer der Prüfsumme keine Bytes vor. Modus „kopie“ wählen.`,
      1,
    );
  }
  const summe = pruefsumme(inhalt);
  const ext = (endung ?? extname(quelle.pfad)).toLowerCase();
  const datei =
    ablage === "inhalt"
      ? `${FASSUNGEN}/${quelle.id}/${summe.slice(0, 12)}.md`
      : `${FASSUNGEN}/${quelle.id}/${summe.slice(0, 12)}${ext}`;
  if (ablage === "kopie") {
    schreibeDatei(wurzel, quelle.id, datei, inhalt);
  } else if (ablage === "inhalt") {
    schreibeDatei(wurzel, quelle.id, datei, await extrahiereInhalt(datei, ext, inhalt));
  }
  const fassung: Fassung = { pruefsumme: summe, datei, erkannt: new Date().toISOString(), ablage };
  quelle.fassungen.push(fassung);
  return fassung;
}

/**
 * Standard-Ablage-Modus einer Quelle: der ablage:<modus> ihres Eintrags in
 * .local/externe-quellen.txt, sonst „referenz“ bei extern:… und „kopie“ für Quellen aus raw/.
 */
export function standardModus(wurzel: string, pfad: string): Ablage {
  if (!istExtern(pfad)) return "kopie";
  const name = externerName(pfad);
  const eintrag = ladeEintraege(wurzel).find((e) => e.name === name);
  return eintrag?.modus ?? "referenz";
}

function schreibeDatei(wurzel: string, quelleId: string, datei: string, inhalt: Buffer | string): void {
  mkdirSync(absolut(wurzel, `${FASSUNGEN}/${quelleId}`), { recursive: true });
  writeFileSync(absolut(wurzel, datei), inhalt);
}

/**
 * Materialisiert eine einzelne als Referenz erfasste Fassung (Ticket #199): `id` ist die Quellen-ID
 * (dann die neueste Fassung) oder die Fassungs-Datei. Die Bytes kommen über den Lese-Seam vom
 * externen Original (Prüfsumme verifiziert) und landen als Kopie bei der Fassungs-Datei in raw/;
 * ablage wird auf „kopie“ gesetzt und das Register gespeichert. Die Fassungs-Datei ändert sich
 * nicht, Belege bleiben gültig. Ist das Original derzeit nicht erreichbar, bricht der Lese-Seam
 * mit herkunft-nicht-aufloesbar ab; die übrigen erwartbaren Fehler werfen Abbruch (Abbruch des Befehls).
 */
export function materialisiereFassung(
  wurzel: string,
  register: Register,
  id: string,
): { quelle: Quelle; fassung: Fassung } {
  const quelle = register.quellen.find((q) => q.id === id);
  const fassung: Fassung | undefined = quelle
    ? letzteFassung(quelle)
    : register.quellen.flatMap((q) => q.fassungen).find((f) => f.datei === id);
  const quelleDerFassung = quelle ?? register.quellen.find((q) => q.fassungen.includes(fassung as Fassung));
  if (!quelleDerFassung || !fassung) {
    throw new Abbruch(`Keine Quelle oder Fassung „${id}“ im Quellenregister.`, 2);
  }
  const ablage = ablageDer(fassung);
  if (ablage === "kopie") {
    throw new Abbruch(
      `Die neueste Fassung von Quelle „${quelleDerFassung.id}“ (${fassung.datei}) liegt schon als Kopie in raw/; nichts zu materialisieren.`,
      2,
    );
  }
  if (ablage !== "referenz") {
    throw new Abbruch(
      `Die Fassung ${fassung.datei} ist als „${ablage}“ abgelegt; materialisieren kann nur Referenz-Fassungen als Kopie nach raw/ ziehen.`,
      2,
    );
  }
  // Bytes über den Lese-Seam: nur erreichbar, wenn das externe Original lesbar ist und die Prüfsumme passt.
  const inhalt = liesFassung(wurzel, register, fassung).inhalt;
  if (pruefsumme(inhalt) !== fassung.pruefsumme) {
    throw new Abbruch(`Prüfsumme der Fassung ${fassung.datei} weicht ab; nichts wird abgelegt.`, 1);
  }
  const ziel = absolut(wurzel, fassung.datei);
  mkdirSync(dirname(ziel), { recursive: true });
  writeFileSync(ziel, inhalt);
  fassung.ablage = "kopie";
  const ablehnung = speichereRegister(wurzel, register);
  if (ablehnung) throw new Abbruch(ablehnung.grund, 1);
  return { quelle: quelleDerFassung, fassung };
}

/** Extrahierter Inhalt einer Fassung als Markdown, über denselben Adapter wie der Auszug. */
async function extrahiereInhalt(datei: string, endung: string, inhalt: Buffer): Promise<string> {
  const adapter = adapterFuer(endung);
  if (!adapter) {
    throw new Abbruch(
      `Inhalt der Fassung ${datei} kann nicht extrahiert werden: kein Adapter für „${endung}“. ` +
        `Ablage „inhalt“ braucht ein bekanntes Format; sonst Modus „kopie“ wählen.`,
      1,
    );
  }
  return await adapter.auszug(inhalt, {
    datei,
    transkriptionsDatei: transkriptionsDatei(datei),
    transkription: null,
    excelZeilen: EXCEL_ZEILEN_STANDARD,
  });
}
