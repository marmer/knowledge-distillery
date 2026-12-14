// Akzentfarbe eines Brains im Portal (#404): Tabs und Seitenleiste tragen die Farbe, damit sofort sichtbar ist, welches
// Brain offen ist. Quelle ist das Theme in oberflaeche.styling (Quartz: theme.colors.lightMode.secondary), falls es ein
// gültiger Hex-Wert ist; sonst eine stabile, aus dem Namen abgeleitete Farbe. Reine Funktionen. Es gibt nur Hex-Werte
// (#rgb, #rrggbb), damit nie etwas anderes in ein style-Attribut gelangt.
import { createHash } from "node:crypto";

export type Akzent = { farbe: string; text: string };

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Normalisiert einen Hex-Wert auf `#rrggbb` in Kleinbuchstaben; alles andere ergibt undefined. */
export function normalisiereHex(wert: unknown): string | undefined {
  if (typeof wert !== "string" || !HEX.test(wert)) return undefined;
  const h = wert.slice(1).toLowerCase();
  return `#${h.length === 3 ? [...h].map((c) => c + c).join("") : h}`;
}

const kanaele = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

function luminanz(hex: string): number {
  const [r, g, b] = kanaele(hex).map((k) => {
    const c = k / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrastverhältnis nach WCAG (1 bis 21) zwischen zwei `#rrggbb`-Farben. */
export function kontrast(a: string, b: string): number {
  const [hell, dunkel] = [luminanz(a), luminanz(b)].sort((x, y) => y - x);
  return (hell + 0.05) / (dunkel + 0.05);
}

const DUNKEL = "#000000"; // Schwarz und Weiß garantieren mindestens 4,5:1 bei jedem Hintergrund
const HELL = "#ffffff";

/** Beschriftungsfarbe mit dem besseren Kontrast zum Hintergrund (Schwarz oder Weiß). */
export const textfarbe = (hintergrund: string): string =>
  kontrast(hintergrund, HELL) >= kontrast(hintergrund, DUNKEL) ? HELL : DUNKEL;

function hslZuHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Stabile Farbe aus dem Namen: Farbton aus dem Hash, Sättigung und Helligkeit fest (immer gut lesbar kombinierbar). */
export const farbeAusName = (name: string): string =>
  hslZuHex(createHash("sha256").update(name).digest().readUInt16BE(0) % 360, 0.55, 0.45);

function themeFarbe(styling: unknown): string | undefined {
  const pfad = ["theme", "colors", "lightMode", "secondary"];
  let aktuell: unknown = styling;
  for (const schluessel of pfad) {
    if (typeof aktuell !== "object" || aktuell === null) return undefined;
    aktuell = (aktuell as Record<string, unknown>)[schluessel];
  }
  return normalisiereHex(aktuell);
}

/** Akzent eines Brains: Theme-Farbe aus `styling`, falls gesetzt und gültig, sonst die aus dem Namen abgeleitete. */
export function akzent(name: string, styling: unknown): Akzent {
  const farbe = themeFarbe(styling) ?? farbeAusName(name);
  return { farbe, text: textfarbe(farbe) };
}
