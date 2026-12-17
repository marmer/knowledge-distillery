// Text eines Frontmatter-Werts. YAML liefert Werte als Text, Zahl, Wahrheitswert, Datum, Liste oder Objekt.
// Eine Liste aus Text gibt wie vor #99 String() (kommagetrennt, „a“ bei einem Eintrag); Objekte und Listen mit
// Objekten ergäben „[object Object]“, deshalb nennt der Ersatz, was fehlt.

type Skalar = string | number | boolean | bigint;

const istSkalar = (wert: unknown): wert is Skalar =>
  typeof wert === "string" || typeof wert === "number" || typeof wert === "boolean" || typeof wert === "bigint";

/** Text des Werts wie String() ihn gibt (Text, Zahlen, Wahrheitswerte, Datumsangaben, Listen aus solchen); sonst der Ersatz (Standard leer). */
export function wertText(wert: unknown, ersatz = ""): string {
  if (istSkalar(wert)) return String(wert);
  if (wert instanceof Date) return wert.toString();
  if (Array.isArray(wert) && wert.every((e) => e === null || e === undefined || e instanceof Date || istSkalar(e))) {
    return wert.join(",");
  }
  return ersatz;
}
