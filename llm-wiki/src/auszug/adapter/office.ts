// Gemeinsame Hilfen für Office-Pakete (xlsx, pptx): ZIP öffnen, XML-Teile lesen, Elemente suchen.
import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import { Abbruch } from "../../abbruch.ts";

/** Namensraum der Beziehungs-IDs (`r:id`) in Office-Dokumenten. */
export const OFFICE_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** Liest einen XML-Teil des Pakets; null, wenn es ihn nicht gibt. */
export type LiesTeil = (pfad: string) => Promise<Element | null>;

/** Öffnet ein Office-Paket; ein beschädigtes Paket wird zu Exit 3 mit `art` in der Meldung. */
export async function oeffnePaket(inhalt: Buffer, art: string): Promise<LiesTeil> {
  let paket: JSZip;
  try {
    paket = await JSZip.loadAsync(inhalt);
  } catch (fehler) {
    throw new Abbruch(`${art}-Datei nicht lesbar (${(fehler as Error).message}).`, 3);
  }
  return async (pfad) => {
    const datei = paket.file(pfad);
    return datei ? new DOMParser().parseFromString(await datei.async("string"), "text/xml").documentElement : null;
  };
}

/** Alle Nachfahren mit dem Elementnamen `name` (`*` = alle). */
export function elemente(wurzel: Element | null, name: string): Element[] {
  if (!wurzel) return [];
  return Array.from(wurzel.getElementsByTagName(name) as unknown as ArrayLike<Element>);
}
