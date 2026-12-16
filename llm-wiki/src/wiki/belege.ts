// Belege einer Seite: die `sources`-Einträge, die auf eine Fassung im Repo zeigen.
// Gemeinsam für die Prüfregeln (stellen, woertlich) und ./brain vergleich.
import { existsSync } from "node:fs";
import { quelleDerFassung } from "../auszug/stellen.ts";
import { felder } from "../felder.ts";
import { absolut } from "../wurzel.ts";
import { wertText } from "./wert.ts";

export type Beleg = { id: string; resource: string; stelle?: string };

/** Alle Belege einer Seite, die auf eine vorhandene Fassung im Repo zeigen. */
export function belegeAufFassungen(wurzel: string, sources: unknown): Beleg[] {
  if (!Array.isArray(sources)) return [];
  return sources.flatMap((q) => {
    const { id, resource, [felder.stelle]: stelle } = (q ?? {}) as Record<string, unknown>;
    if (typeof resource !== "string" || !quelleDerFassung(resource)) return [];
    if (!existsSync(absolut(wurzel, resource.replace(/^\/+/, "")))) return []; // meldet quellen-pfade
    return [{ id: wertText(id), resource, stelle: typeof stelle === "string" && stelle.trim() ? stelle : undefined }];
  });
}
