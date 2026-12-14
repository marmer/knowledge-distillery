// ./brain kennzahlen: Messwerte des Wikis für die Retro (JSON).
// Meldet auch, ob die Navigation über Indizes noch reicht (größter Index gegen die Grenze der Ziel-Seite).
import { Abbruch } from "../abbruch.ts";
import { ladeRegister } from "../quellen/register.ts";
import { indexGrenze } from "../wiki/index-grenze.ts";
import { felder } from "../felder.ts";
import { erwarteteIndizes } from "../wiki/indizes.ts";
import { alleMarken } from "../wiki/pruefkorb.ts";
import { abdeckung, belegeinheiten } from "../wiki/belegeinheiten.ts";
import { deckungKennzahlen, hatArc42 } from "../wiki/arc42.ts";
import { istInhaltsseite, ladeSeiten } from "../wiki/seiten.ts";
import { stufenZaehlung } from "../wiki/vertrauen.ts";

export function kennzahlen(wurzel: string, argumente: string[]): number {
  if (argumente.length > 0) throw new Abbruch(`Unbekannte Argumente: ${argumente.join(" ")}`);

  const marken = { widerspruch: 0, unbelegt: 0 };
  for (const marke of alleMarken(wurzel)) marken[marke.art]++;

  const alleSeiten = ladeSeiten(wurzel);
  // Ab mehr Einträgen in einem Index (nach der Aufteilung durch aufbereiten) lohnt eine Suche.
  const grenze = indexGrenze(alleSeiten);
  let groessterIndex = "";
  let eintraege = -1;
  let unterIndizes = 0;
  for (const [datei, inhalt] of erwarteteIndizes(wurzel)) {
    if (inhalt.includes(`${felder.indexTeil}: true`)) unterIndizes++;
    const anzahl = inhalt.split("\n").filter((zeile) => zeile.startsWith("* [")).length;
    if (anzahl > eintraege) [groessterIndex, eintraege] = [datei, anzahl];
  }

  const je = alleSeiten
    .map((seite) => ({ datei: seite.datei, ...abdeckung(belegeinheiten(seite)) }))
    .filter((a) => a.einheiten > 0);
  const einheiten = je.reduce((summe, a) => summe + a.einheiten, 0);
  const belegt = je.reduce((summe, a) => summe + a.belegt, 0);

  const ergebnis = {
    quellen: ladeRegister(wurzel).quellen.length,
    seiten: alleSeiten.filter(istInhaltsseite).length,
    // Vertrauensstufen der Inhaltsseiten (Schema, „Vertrauensstufe“); ohne Prüfkorb und Retro.
    vertrauensstufen: stufenZaehlung(alleSeiten),
    belegabdeckung: {
      einheiten,
      belegt,
      anteil: einheiten === 0 ? 1 : Math.round((belegt / einheiten) * 100) / 100,
      seiten: je,
    },
    marken,
    navigation: {
      groessterIndex,
      eintraege: Math.max(eintraege, 0),
      grenze,
      sucheNoetig: eintraege > grenze,
      unterIndizes,
    },
    // Nur in Wikis mit eingerichtetem Bereich arc42 (Schema, „Bereich arc42“).
    ...(hatArc42(wurzel) ? { arc42: deckungKennzahlen(alleSeiten) } : {}),
  };
  console.log(JSON.stringify(ergebnis, null, 2));
  return 0;
}
