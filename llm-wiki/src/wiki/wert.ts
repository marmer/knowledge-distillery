// Text eines Frontmatter-Werts. YAML liefert Werte als Text, Zahl, Wahrheitswert, Datum, Liste oder Objekt;
// String() auf Listen und Objekten ergäbe „[object Object]“, deshalb nennt der Ersatz, was fehlt.

/** Text des Werts; Text, Zahlen, Wahrheitswerte und Datumsangaben (wie String()), sonst der Ersatz (Standard leer). */
export function wertText(wert: unknown, ersatz = ""): string {
  if (typeof wert === "string" || typeof wert === "number" || typeof wert === "boolean" || typeof wert === "bigint") {
    return String(wert);
  }
  if (wert instanceof Date) return wert.toString();
  return ersatz;
}
