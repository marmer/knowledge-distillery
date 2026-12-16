// Ablösung (OKF §5.4, §6.2): `status: deprecated` und `superseded_by` (Pfad mit führendem `/`, ab Wurzel von content/).
// Einzige Stelle der Regel; pruefen und hinweise nutzen sie.
import { istInhaltsseite, type Seite } from "./seiten.ts";
import { zielDatei } from "./verweise.ts";
import { wertText } from "./wert.ts";

export const STATUSWERTE = ["draft", "stable", "deprecated"] as const;

/** Ein Frontmatter-Feld als getrimmter Text; null, wenn leer oder fehlend. */
export function textfeld(seite: Seite, feld: string): string | null {
  const wert = seite.frontmatter?.[feld];
  if (wert === undefined || wert === null) return null;
  const text = wertText(wert).trim();
  return text === "" ? null : text;
}

/** Der `status` als Text; null, wenn leer oder fehlend. */
export function statusVon(seite: Seite): string | null {
  return textfeld(seite, "status");
}

export function istErsetzt(seite: Seite): boolean {
  return statusVon(seite) === "deprecated";
}

/** Der Nachfolger-Verweis (`superseded_by`); null, wenn leer oder fehlend. */
export function nachfolgerVon(seite: Seite): string | null {
  return textfeld(seite, "superseded_by");
}

const HINWEIS_MARKE = "<!-- abgeleitet: ersetzt -->";

/**
 * Seitentext mit aktuellem Ersetzt-Hinweis (abgeleitet, wie das Stufenfeld): ein Hinweiskasten mit Link auf die
 * Nachfolgerin gleich nach dem Frontmatter, nur bei `deprecated` mit auflösbarem `superseded_by`; sonst wird er entfernt.
 * `text` ist der Seitentext (ggf. schon mit Stufenfeld). Ohne Frontmatter kommt er unverändert zurück.
 */
export function mitErsetztHinweis(wurzel: string, seite: Seite, text: string): string {
  const zeilen = text.split("\n");
  if (zeilen[0].trimEnd() !== "---") return text;
  const ende = zeilen.findIndex((zeile, i) => i > 0 && zeile.trimEnd() === "---");
  if (ende < 0) return text;
  const vor = zeilen.slice(0, ende + 1);
  let rest = zeilen.slice(ende + 1);
  // Vorhandenen Hinweis (Marke und Kasten, davor nur Leerzeilen) samt folgenden Leerzeilen entfernen.
  const alt = rest.indexOf(HINWEIS_MARKE);
  if (alt >= 0 && rest.slice(0, alt).every((zeile) => zeile.trim() === "")) {
    rest = rest.slice(alt + 2);
    while (rest.length > 0 && rest[0].trim() === "") rest.shift();
    rest.unshift("");
  }
  if (rest[0] !== "") rest.unshift("");
  const nachfolger = nachfolgerVon(seite);
  if (!istErsetzt(seite) || nachfolger === null || zielDatei(wurzel, nachfolger, seite.ordner) === null)
    return [...vor, ...rest].join("\n");
  return [...vor, "", HINWEIS_MARKE, `> [!warning] Ersetzt durch [${nachfolger}](${nachfolger})`, ...rest].join("\n");
}

/** Seiten, deren Ersetzt-Hinweis `aufbereiten` schreibt: Pfad → erwarteter Text (aufbauend auf `basis`, sonst dem Seitentext). */
export function erwarteteErsetztHinweise(
  wurzel: string,
  seiten: Seite[],
  basis: Map<string, string>,
): Map<string, string> {
  const ergebnis = new Map<string, string>();
  for (const s of seiten.filter(istInhaltsseite)) {
    const text = mitErsetztHinweis(wurzel, s, basis.get(s.datei) ?? s.text);
    if (text !== (basis.get(s.datei) ?? s.text)) ergebnis.set(s.datei, text);
  }
  return ergebnis;
}
