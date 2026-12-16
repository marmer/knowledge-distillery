// Abgeleitete index.md je Ordner (ADR 0004). Dieselbe Berechnung nutzen `aufbereiten`
// (schreibt) und die Regel `index-aktuell` (vergleicht).
import { existsSync } from "node:fs";
import { stringify } from "yaml";
import { felder } from "../felder.ts";
import { CONTENT, absolut } from "../wurzel.ts";
import { ARC42_BEREICH, KAPITEL, arc42Ordner, hatArc42, kapitelZuOrdner, uebersichtsTabelle } from "./arc42.ts";
import { indexGrenze } from "./index-grenze.ts";
import { type Seite, istInhaltsseite, ladeSeite, ladeSeiten, ordnerInContent } from "./seiten.ts";

export const OKF_VERSION = "0.3";

const HINWEIS =
  "<!-- Erzeugt von ./brain aufbereiten. Nur title und description im Frontmatter bleiben erhalten; der Rest wird überschrieben. -->";

/** Höchste Präfixlänge, nach der Einträge mit gleichem Anfang noch fein geteilt werden; danach nach Anzahl. */
const MAX_PRAEFIX = 6;

/** Ordner (relativ zu content/) der vorhandenen Unter-Indizes, auch veralteter. */
function vorhandeneTeilOrdner(wurzel: string): string[] {
  return ordnerInContent(wurzel).filter((ordner) => {
    if (ordner === "" || !ordner.slice(ordner.lastIndexOf("/") + 1).startsWith("index-")) return false;
    const datei = indexDatei(ordner);
    return existsSync(absolut(wurzel, datei)) && ladeSeite(wurzel, datei).frontmatter?.[felder.indexTeil] === true;
  });
}

/** Vorhandene Unter-Indizes (Pfad der index.md), die `aufbereiten` nicht mehr erzeugen würde. */
export function veralteteTeilIndizes(wurzel: string): string[] {
  const erwartet = erwarteteIndizes(wurzel);
  return vorhandeneTeilOrdner(wurzel)
    .map(indexDatei)
    .filter((datei) => !erwartet.has(datei));
}

type Eintrag = { titel: string; zeile: string; schluessel: string };

/** Sortierschlüssel: ohne Akzente, klein; alles außer a-z wird „0“ (Ziffern und Sonderzeichen vor den Buchstaben). */
function schluessel(titel: string): string {
  return [...titel.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss")]
    .map((c) => (/[a-z]/.test(c) ? c : "0"))
    .join("");
}

type Teil = { eintraege: Eintrag[]; laenge: number };

/** Zerlegt sortierte Einträge in Teile mit höchstens `grenze` Einträgen; Teile beginnen an Präfixgrenzen. */
function teile(eintraege: Eintrag[], grenze: number, laenge = 1): Teil[] {
  const ergebnis: Teil[] = [];
  let aktuell: Eintrag[] = [];
  const abschliessen = () => {
    if (aktuell.length) ergebnis.push({ eintraege: aktuell, laenge });
    aktuell = [];
  };
  for (const gruppe of gruppiere(eintraege, laenge)) {
    if (gruppe.length > grenze) {
      abschliessen();
      ergebnis.push(...zerlegeGrosseGruppe(gruppe, grenze, laenge));
    } else {
      if (aktuell.length + gruppe.length > grenze) abschliessen();
      aktuell.push(...gruppe);
    }
  }
  abschliessen();
  return ergebnis;
}

/** Aufeinanderfolgende Einträge mit gleichem Präfix der Länge `laenge`. */
function gruppiere(eintraege: Eintrag[], laenge: number): Eintrag[][] {
  const gruppen: Eintrag[][] = [];
  for (const e of eintraege) {
    const letzte = gruppen[gruppen.length - 1];
    if (letzte && letzte[0].schluessel.slice(0, laenge) === e.schluessel.slice(0, laenge)) letzte.push(e);
    else gruppen.push([e]);
  }
  return gruppen;
}

/** Eine Präfixgruppe über `grenze` wird nach dem nächsten Buchstaben geteilt; ab MAX_PRAEFIX nach Anzahl. */
function zerlegeGrosseGruppe(gruppe: Eintrag[], grenze: number, laenge: number): Teil[] {
  if (laenge < MAX_PRAEFIX) return teile(gruppe, grenze, laenge + 1);
  const ergebnis: Teil[] = [];
  for (let i = 0; i < gruppe.length; i += grenze) ergebnis.push({ eintraege: gruppe.slice(i, i + grenze), laenge });
  return ergebnis;
}

/** Lesbare Bereichsgrenze: reine „0“-Schlüssel heißen „0-9“ (Titel beginnt mit Ziffer) oder „Sonstige“. */
function anzeige(schluesselteil: string, titel: string): string {
  if (/^0+$/.test(schluesselteil)) return /^\p{Nd}/u.test(titel) ? "0-9" : "Sonstige";
  return schluesselteil.toUpperCase().replaceAll("0", "#");
}

/** Ordnername-Teil: Nullketten werden zu „0“. */
function kurz(schluesselteil: string): string {
  return /^0+$/.test(schluesselteil) ? "0" : schluesselteil;
}

/** Erwarteter Inhalt jeder index.md: Pfad relativ zur Wurzel → Text. */
export function erwarteteIndizes(wurzel: string): Map<string, string> {
  const alleSeiten = ladeSeiten(wurzel);
  const seiten = alleSeiten.filter(istInhaltsseite);
  const grenze = indexGrenze(alleSeiten);
  const teilOrdner = new Set(vorhandeneTeilOrdner(wurzel));
  // Der arc42-Bereich bringt seine zwölf Kapitelordner mit, auch wenn sie noch leer sind.
  const bereichOrdner = hatArc42(wurzel) ? arc42Ordner() : [];
  const alleOrdner = [...new Set([...ordnerInContent(wurzel), ...bereichOrdner])]
    .filter((o) => !teilOrdner.has(o))
    .sort((a, b) => a.localeCompare(b));
  const ergebnis = new Map<string, string>();

  // Erst alle Köpfe, damit Einträge für Unterordner nicht von der Reihenfolge abhängen.
  const koepfe = new Map<string, { title: string; description: string }>();
  for (const ordner of alleOrdner) {
    const datei = indexDatei(ordner);
    const bisher = existsSync(absolut(wurzel, datei)) ? ladeSeite(wurzel, datei).frontmatter : null;
    const standard = standardKopf(ordner);
    const title = text(bisher?.title) ?? standard.title;
    const description = text(bisher?.description) ?? standard.description;
    koepfe.set(ordner, { title, description });
  }

  for (const ordner of alleOrdner) {
    const datei = indexDatei(ordner);
    const kopf = ordner === "" ? { okf_version: OKF_VERSION, ...koepfe.get(ordner) } : koepfe.get(ordner);

    const unterordner = alleOrdner
      .filter((o) => o !== "" && elternordner(o) === ordner)
      .map((o) => eintrag(koepfe.get(o)!.title, `/${o}/index.md`, koepfe.get(o)!.description));
    const eigene: Eintrag[] = seiten
      .filter((s) => s.ordner === ordner)
      .map((s) => ({ titel: titelVon(s), s }))
      .map(({ titel, s }) => ({
        titel,
        zeile: eintrag(titel, `/${s.datei.slice(CONTENT.length + 1)}`, text(s.frontmatter?.description)),
        schluessel: schluessel(titel),
      }))
      // Nach dem Schlüssel sortieren, nach dem auch geteilt wird; der Titel ordnet nur innerhalb gleicher Schlüssel.
      .sort((a, b) => {
        if (a.schluessel !== b.schluessel) return a.schluessel < b.schluessel ? -1 : 1;
        return a.titel.localeCompare(b.titel, "de");
      });

    let liste: string[];
    if (ordner === ARC42_BEREICH) {
      // Übersicht des Bereichs: abgeleitet aus den Kapitelseiten, statt der gewöhnlichen Liste.
      liste = [uebersichtsTabelle(alleSeiten)];
    } else if (unterordner.length + eigene.length > grenze) {
      // Zu groß: Unterordner bleiben im Bereichs-Index, die Seiten gehen in Unter-Indizes.
      const namen = new Set<string>();
      const verweise = teile(eigene, grenze).map((teil) => {
        const von = teil.eintraege[0].schluessel.slice(0, teil.laenge);
        const bis = teil.eintraege[teil.eintraege.length - 1].schluessel.slice(0, teil.laenge);
        const bereich = von === bis ? kurz(von) : `${kurz(von)}-${kurz(bis)}`;
        const basis = `index-${bereich}`;
        let name = basis;
        for (let n = 2; namen.has(name); n++) name = `${basis}-${n}`;
        namen.add(name);
        const unterOrdner = ordner === "" ? name : `${ordner}/${name}`;
        const ersterTitel = teil.eintraege[0].titel;
        const letzterTitel = teil.eintraege[teil.eintraege.length - 1].titel;
        const bezeichnung =
          von === bis ? anzeige(von, ersterTitel) : `${anzeige(von, ersterTitel)}–${anzeige(bis, letzterTitel)}`;
        const beschreibung = `${teil.eintraege.length} Einträge, ${teil.eintraege[0].titel} bis ${teil.eintraege[teil.eintraege.length - 1].titel}`;
        const unterKopf = {
          title: `${koepfe.get(ordner)!.title}: ${bezeichnung}`,
          description: beschreibung,
          [felder.indexTeil]: true,
        };
        ergebnis.set(
          indexDatei(unterOrdner),
          `---\n${stringify(unterKopf)}---\n\n${HINWEIS}\n\n${teil.eintraege.map((e) => e.zeile).join("\n")}\n`,
        );
        return eintrag(bezeichnung, `/${unterOrdner}/index.md`, beschreibung);
      });
      liste = [...unterordner, ...verweise];
    } else {
      liste = [...unterordner, ...eigene.map((e) => e.zeile)];
    }
    const version = ordner === "" ? `OKF ${OKF_VERSION}\n\n` : "";
    ergebnis.set(
      datei,
      `---\n${stringify(kopf)}---\n\n${HINWEIS}\n\n${version}${liste.length ? liste.join("\n") + "\n" : ""}`,
    );
  }
  return ergebnis;
}

/** Titel und Beschreibung, solange die index.md keine eigenen hat. */
function standardKopf(ordner: string): { title: string; description: string } {
  if (ordner === "") return { title: "Wiki", description: "Einstieg in alle Bereiche dieses Wikis" };
  if (ordner === ARC42_BEREICH) {
    return {
      title: "arc42",
      description: `Architekturdokumentation nach arc42: ${KAPITEL.length} Kapitel mit Seiten, Belegeinheiten und Stand`,
    };
  }
  const kapitel = kapitelZuOrdner(ordner);
  if (kapitel) {
    return { title: `${kapitel.nr} ${kapitel.titel}`, description: `Seiten zu arc42-Kapitel ${kapitel.nr}` };
  }
  const title = ordnerTitel(ordner);
  return { title, description: `Seiten im Bereich ${title}` };
}

function indexDatei(ordner: string): string {
  return ordner === "" ? `${CONTENT}/index.md` : `${CONTENT}/${ordner}/index.md`;
}

function elternordner(ordner: string): string {
  const i = ordner.lastIndexOf("/");
  return i < 0 ? "" : ordner.slice(0, i);
}

function ordnerTitel(ordner: string): string {
  const name = ordner.slice(ordner.lastIndexOf("/") + 1).replaceAll("-", " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function titelVon(seite: Seite): string {
  return text(seite.frontmatter?.title) ?? seite.name.replace(/\.md$/, "");
}

function text(wert: unknown): string | undefined {
  return typeof wert === "string" && wert.trim() !== "" ? wert.trim() : undefined;
}

/** Listeneintrag im OKF-Format: `* [Titel](url) - Beschreibung` */
function eintrag(titel: string, url: string, beschreibung?: string): string {
  const linktext = titel.replace(/([[\]\\])/g, "\\$1");
  const zusatz = beschreibung ? ` - ${beschreibung.replace(/\s+/g, " ")}` : "";
  return `* [${linktext}](${encodeURI(url)})${zusatz}`;
}
