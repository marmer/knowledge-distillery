// Bildlastige Folien und PDF-Seiten der Fassung ohne Transkription (Hinweis `bildlastig`):
// gemeinsame Ermittlung für `./brain hinweise` und die Direktmeldung von `./brain auszug`.
import { existsSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import type { Fassung } from "../quellen/register.ts";
import { adapterFuer, transkriptionsDatei } from "./adapter.ts";
import { zerlegeTranskription } from "./stellentranskription.ts";
import { absolut } from "../wurzel.ts";

export type Bildlastig = {
  /** Art der Stellen („Folie“ oder „Seite“), wie `transkriptionJeStelle` sie nennt. */
  art: string;
  /** Nummern der bildlastigen Stellen ohne Transkription. */
  nummern: number[];
  /** Meldung mit der Abhilfe (Bild ansehen, abschreiben, `./brain transkription`). */
  meldung: string;
};

/** Bildlastige Stellen der Fassung ohne Transkription; null, wenn der Adapter sie nicht erkennt (z. B. Markdown). */
export async function bildlastigOffen(wurzel: string, fassung: Fassung): Promise<Bildlastig | null> {
  const adapter = adapterFuer(extname(fassung.datei));
  const art = adapter?.transkriptionJeStelle;
  if (!adapter?.bildlastig || !art || !existsSync(absolut(wurzel, fassung.datei))) return null;
  let nummern: number[];
  try {
    nummern = await adapter.bildlastig(readFileSync(absolut(wurzel, fassung.datei)));
  } catch {
    return null; // unlesbare Dateien meldet `auszug`, nicht dieser Hinweis
  }
  const ablage = absolut(wurzel, transkriptionsDatei(fassung.datei));
  let schon = new Set<string>();
  if (existsSync(ablage)) {
    try {
      schon = new Set(zerlegeTranskription(readFileSync(ablage, "utf8"), art).keys());
    } catch {
      // ungültige Ablage: nichts gilt als transkribiert
    }
  }
  const offen = nummern.filter((n) => !schon.has(String(n)));
  if (!offen.length) return null;
  const liste = offen.map((n) => `${art} ${n}`).join(", ");
  return {
    art,
    nummern: offen,
    meldung:
      `Bildlastig ohne Transkription: ${liste}. ` +
      `Ansehen, den Text abschreiben und mit ./brain transkription ${fassung.datei} <datei> ablegen ` +
      `(Marke [Stelle: ${art} <Nummer>] je ${art}); sonst fehlt der Inhalt im Wiki.`,
  };
}
