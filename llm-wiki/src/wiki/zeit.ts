// Zeitwerte aus dem Frontmatter: YAML liefert Zeitpunkte je nach Schreibweise als Date oder als Text.

/** Zeitpunkt in Millisekunden; NaN, wenn `wert` kein Zeitpunkt ist. */
export function zeitwert(wert: unknown): number {
  if (wert instanceof Date) return wert.getTime();
  return typeof wert === "string" ? Date.parse(wert) : Number.NaN;
}

/** Zeitpunkt als Text (ISO 8601 bei Date), wie er im Frontmatter steht. */
/** Probelauf des PR-Jobs (Ticket #45, zweiter Lauf): Kommentar zur Textform eines Zeitwerts. */
export function zeitText(wert: unknown): string {
  return wert instanceof Date ? wert.toISOString() : String(wert);
}
