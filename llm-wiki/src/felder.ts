// Frontmatter-Feldnamen (ADR 0007): einziger Ort, der Feldnamen kennt. Sie hängen vom Format des Brains ab;
// der CLI-Einstieg stellt sie nach dem Öffnen des Brains ein (stelleFelderEin). Nur die Migrationsschritte
// dürfen außerdem Namen älterer Formate kennen. Format 1 bleibt hier, solange die Engine es im Versionsfenster liest.

export type Feldnamen = {
  /** Stelle eines Belegs in `sources[]` */
  stelle: string;
  /** Kapitel einer arc42-Seite */
  kapitel: string;
  /** Deckungsurteil eines arc42-Kapitels */
  deckung: string;
  /** Stand der Ziel-Seite bzw. Vermerk auf Quellenseiten */
  zielStand: string;
  /** Grenze für Indizes (Ziel-Seite) */
  indexGrenze: string;
  /** Grenze für „großes Blatt“ bei Excel (Ziel-Seite) */
  excelZeilen: string;
  /** Marke eines erzeugten Unter-Indexes */
  indexTeil: string;
};

const FORMAT_1: Feldnamen = {
  stelle: "x-wiki-stelle",
  kapitel: "x-wiki-kapitel",
  deckung: "x-wiki-deckung",
  zielStand: "x-wiki-ziel-stand",
  indexGrenze: "x-wiki-index-grenze",
  excelZeilen: "x-wiki-excel-zeilen",
  indexTeil: "x-wiki-index-teil",
};

const FORMAT_2: Feldnamen = {
  stelle: "x-brain-stelle",
  kapitel: "x-brain-kapitel",
  deckung: "x-brain-deckung",
  zielStand: "x-brain-ziel-stand",
  indexGrenze: "x-brain-index-grenze",
  excelZeilen: "x-brain-excel-zeilen",
  indexTeil: "x-brain-index-teil",
};

const NACH_FORMAT: Record<number, Feldnamen> = { 1: FORMAT_1, 2: FORMAT_2 };

export function feldnamen(format: number): Feldnamen {
  const namen = NACH_FORMAT[format];
  if (!namen) throw new Error(`Keine Feldnamen für Format ${format}`);
  return namen;
}

/** Die für den laufenden Prozess gültigen Feldnamen; bis zur Einstellung gilt das aktuelle Format 2. */
export const felder: Feldnamen = { ...FORMAT_2 };

/** Stellt die Feldnamen auf das Format des geöffneten Brains ein. */
export function stelleFelderEin(format: number): void {
  Object.assign(felder, feldnamen(format));
}
