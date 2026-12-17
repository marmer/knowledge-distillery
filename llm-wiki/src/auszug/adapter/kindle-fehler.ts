// Meldungen des Kindle-Adapters (kindle.ts), eigene Datei ohne Abhängigkeit vom EPUB-Adapter.
import { Abbruch } from "../../abbruch.ts";

/** Übersetzt das Scheitern des Hilfswerkzeugs (Exit-Code 2 = DRM, 3 = nicht lesbar) in einen Abbruch mit Exit-Code 3. */
export function umwandlungsFehler(
  fehler: { code?: number | string; stderr?: string; killed?: boolean },
  format: string,
): Abbruch {
  if (fehler.code === "ENOENT") {
    return new Abbruch(
      `${format}-Datei nicht lesbar: das Umwandlungswerkzeug fehlt (es gehört ins Werkzeug-Image).`,
      3,
    );
  }
  if (fehler.code === 2) {
    return new Abbruch(
      `${format}-Datei ist durch DRM geschützt und nicht lesbar; die Engine entfernt kein DRM. Eine Fassung ohne Kopierschutz verwenden.`,
      3,
    );
  }
  const grund = fehler.killed
    ? "Zeitüberschreitung bei der Umwandlung"
    : (fehler.stderr ?? "").trim() || "unbekannter Fehler";
  return new Abbruch(`${format}-Datei nicht lesbar (${grund}).`, 3);
}
