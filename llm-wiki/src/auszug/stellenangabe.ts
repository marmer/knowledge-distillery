// Stellenangabe: `<kennung>` oder `<kennung> – <titel>` (z. B. `Abschnitt 1.2 – Ziele`).
// So steht sie in der Stellenmarke des Auszugs und im Feld stelle; hier zerlegt und gebildet.

export type Stellenangabe = { kennung: string; titel?: string };

const TRENNER = " – ";

/** Zerlegt eine Stellenangabe an der ersten Trennung; der Titel darf selbst „ – “ enthalten. */
export function parseStellenangabe(angabe: string): Stellenangabe {
  const [kennung, ...titel] = angabe.split(TRENNER);
  return { kennung: kennung.trim(), titel: titel.length ? titel.join(TRENNER).trim() : undefined };
}

/** Umkehrung von parseStellenangabe. */
export function formatiereStellenangabe({ kennung, titel }: Stellenangabe): string {
  return titel ? `${kennung}${TRENNER}${titel}` : kennung;
}
