// Format-Pakete: Mehrere Formate desselben Werks (z. B. EPUB und PDF) bilden lokal ein Paket.
// Nur die am besten lesbare Datei ist Quelle; die übrigen sind Varianten und erscheinen weder als
// eigene Quelle noch als „offen“. Pfade stehen nur in .local/externe-quellen.txt, nie im Register.
import { extname } from "node:path";

/**
 * Rangfolge der Formate, bestes zuerst. Ein neues lesbares Format (z. B. AZW3, MOBI) wird hier
 * an der passenden Stelle eingefügt; unbekannte Endungen haben den niedrigsten Rang.
 */
export const FORMAT_RANGFOLGE: readonly string[] = [".epub", ".pdf", ".docx"];

/** Rang einer Datei: kleiner ist besser; unbekannte Endungen stehen hinter allen bekannten. */
export function formatRang(pfad: string): number {
  const i = FORMAT_RANGFOLGE.indexOf(extname(pfad).toLowerCase());
  return i < 0 ? FORMAT_RANGFOLGE.length : i;
}

export type PaketEintrag = { name: string; pfad: string; variante?: string };

export type Paket = {
  /** Name des Haupteintrags */
  haupt: string;
  /** Name des Eintrags mit der besten Datei (Hauptdatei oder Variante) */
  beste: string;
  /** Namen der Eintrage, die nicht Quelle werden */
  varianten: string[];
};

/** Pakete aus den Einträgen (nur Haupteinträge mit mindestens einer Variante). Bei gleichem Rang gewinnt der frühere Eintrag. */
export function bildePakete(eintraege: PaketEintrag[]): Paket[] {
  return eintraege
    .filter((h) => eintraege.some((e) => e.variante === h.name))
    .map((h) => {
      const mitglieder = [h, ...eintraege.filter((e) => e.variante === h.name)];
      const beste = mitglieder.reduce((b, e) => (formatRang(e.pfad) < formatRang(b.pfad) ? e : b), h);
      return {
        haupt: h.name,
        beste: beste.name,
        varianten: mitglieder.filter((e) => e !== beste).map((e) => e.name),
      };
    });
}
