// Vertrauensstufe einer Seite (OKF §5.3): wird berechnet, nie gespeichert.
// Einzige Stelle der Regel; Kennzahlen, Hinweise und die Oberfläche nutzen sie.
import { SEITENTYP, istInhaltsseite, seitentyp, type Seite } from "./seiten.ts";
import { zeitwert } from "./zeit.ts";

export type Vertrauensstufe = "ungeprueft" | "maschinell" | "menschlich";

/** Lesbare deutsche Bezeichnung je Stufe. */
export const STUFE_TEXT: Record<Vertrauensstufe, string> = {
  ungeprueft: "ungeprüft",
  maschinell: "maschinell bestätigt",
  menschlich: "von Menschen geprüft",
};

/**
 * Stufe aus `generated.at` und `verified`: aktuell ist ein Eintrag, wenn sein `at` nicht vor `generated.at` liegt
 * (oder `generated` fehlt). Kein aktueller Eintrag: ungeprüft; ein aktueller `human:`-Eintrag: menschlich; sonst maschinell.
 */
export function vertrauensstufe(frontmatter: Record<string, unknown> | null | undefined): Vertrauensstufe {
  const erzeugt = zeitwert((frontmatter?.generated as Record<string, unknown> | undefined)?.at);
  const liste = Array.isArray(frontmatter?.verified) ? (frontmatter.verified as Record<string, unknown>[]) : [];
  const aktuell = liste.filter((e) => {
    const at = zeitwert(e?.at);
    return !Number.isNaN(at) && (Number.isNaN(erzeugt) || at >= erzeugt);
  });
  if (aktuell.length === 0) return "ungeprueft";
  // Nur ein Text als `by` zählt: Eine Liste verletzt die Form der Regel verified-form und gibt keine menschliche Stufe.
  return aktuell.some((e) => typeof e?.by === "string" && e.by.startsWith("human:")) ? "menschlich" : "maschinell";
}

/** Seitentypen, die nicht in die Zählung der Stufen eingehen. */
const NICHT_GEZAEHLT = new Set<string>([SEITENTYP.pruefkorb, SEITENTYP.retro]);

/** Seiten, die in die Zählung der Stufen eingehen: Inhaltsseiten ohne Prüfkorb und Retro. */
export function zaehltFuerStufen(seite: Seite): boolean {
  return istInhaltsseite(seite) && !NICHT_GEZAEHLT.has(seitentyp(seite));
}

export function stufenZaehlung(seiten: Seite[]) {
  const zaehlung = { ungeprueft: 0, maschinell: 0, menschlich: 0, gesamt: 0 };
  for (const s of seiten.filter(zaehltFuerStufen)) {
    zaehlung[vertrauensstufe(s.frontmatter)]++;
    zaehlung.gesamt++;
  }
  return zaehlung;
}

/** Abgeleitetes Frontmatter-Feld, in dem `./brain aufbereiten` die Stufe lesbar für die Oberfläche festhält. */
export const STUFE_FELD = "vertrauensstufe";

/**
 * Seitentext mit aktuellem Stufenfeld: ersetzt die Zeile des Feldes im Frontmatter oder fügt sie
 * vor dem Ende des Frontmatters an; der übrige Text bleibt unverändert.
 * Ohne Frontmatter (oder mit unlesbarem) kommt der Text unverändert zurück.
 */
export function mitStufenfeld(seite: Seite): string {
  if (seite.frontmatter === null || seite.baum.children[0]?.type !== "yaml") return seite.text;
  const zeilen = seite.text.split("\n");
  const ende = zeilen.findIndex((zeile, i) => i > 0 && zeile.trimEnd() === "---");
  if (zeilen[0].trimEnd() !== "---" || ende < 0) return seite.text;
  const neu = `${STUFE_FELD}: ${STUFE_TEXT[vertrauensstufe(seite.frontmatter)]}`;
  const kopf = zeilen.slice(1, ende).filter((zeile) => !zeile.startsWith(`${STUFE_FELD}:`));
  return [zeilen[0], ...kopf, neu, ...zeilen.slice(ende)].join("\n");
}

/** Seiten, deren Stufenfeld `aufbereiten` schreibt: Pfad → erwarteter Text. */
export function erwarteteStufenfelder(seiten: Seite[]): Map<string, string> {
  return new Map(seiten.filter(zaehltFuerStufen).map((s) => [s.datei, mitStufenfeld(s)]));
}
