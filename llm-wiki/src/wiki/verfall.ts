// Verfallsdatum `stale_after` (OKF §5.5): absoluter Zeitpunkt (RFC 3339) oder nur Datum (Beginn des Tages in UTC).
// Leer oder fehlend gilt als nicht gesetzt. Einzige Stelle der Regel; pruefen und hinweise nutzen sie.
import { zeitwert } from "./zeit.ts";
import { wertText } from "./wert.ts";

export type Verfall = { art: "nicht-gesetzt" } | { art: "unlesbar"; wert: string } | { art: "gesetzt"; zeit: number };

export function verfall(frontmatter: Record<string, unknown> | null | undefined): Verfall {
  const wert = frontmatter?.stale_after;
  if (wert === undefined || wert === null || (typeof wert === "string" && wert.trim() === "")) {
    return { art: "nicht-gesetzt" };
  }
  const zeit = typeof wert === "string" ? zeitwert(wert.trim()) : zeitwert(wert);
  return Number.isNaN(zeit) ? { art: "unlesbar", wert: wertText(wert) } : { art: "gesetzt", zeit };
}
