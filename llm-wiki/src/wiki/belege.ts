// Belege einer Seite: die `sources`-Einträge, die auf eine Fassung im Repo zeigen.
// Gemeinsam für die Prüfregeln (stellen, woertlich) und ./brain vergleich.
import { quelleDerFassung } from "../auszug/stellen.ts";
import { istFassungErreichbar } from "../quellen/fassung.ts";
import { type Register } from "../quellen/register.ts";
import { felder } from "../felder.ts";
import { wertText } from "./wert.ts";

export type Beleg = { id: string; resource: string; stelle?: string };

/**
 * Alle Belege einer Seite, die auf eine erreichbare Fassung zeigen. Erreichbarkeit entscheidet der
 * Lese-Seam (Spec #195, Ticket #203): Kopie in raw/ oder referenz/inhalt mit auflösbarem Original —
 * nicht mehr per existsSync am Ablageort, damit Referenz-Fassungen ohne Bytes in raw/ nicht
 * stillschweigend wegfallen. Nicht erreichbare Fassungen fallen weiterhin weg (die Meldung kommt
 * von quellen-pfade/hinweisen).
 */
export function belegeAufFassungen(wurzel: string, register: Register, sources: unknown): Beleg[] {
  if (!Array.isArray(sources)) return [];
  return sources.flatMap((q) => {
    const { id, resource, [felder.stelle]: stelle } = (q ?? {}) as Record<string, unknown>;
    if (typeof resource !== "string" || !quelleDerFassung(resource)) return [];
    const datei = resource.replace(/^\/+/, "");
    const fassung = register.quellen.flatMap((quelle) => quelle.fassungen).find((f) => f.datei === datei);
    if (!fassung || !istFassungErreichbar(wurzel, register, fassung)) return []; // meldet quellen-pfade
    return [{ id: wertText(id), resource, stelle: typeof stelle === "string" && stelle.trim() ? stelle : undefined }];
  });
}
