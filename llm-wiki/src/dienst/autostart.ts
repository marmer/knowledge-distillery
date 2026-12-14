// Autostart des Portals (ADR 0009): Die Registry ist die Quelle des Schalters `autostart` je Brain. Dieses Modul liest
// sie (bei jedem Aufruf frisch, damit ein im Portal gesetzter Schalter auch nach einem Neustart des Containers gilt),
// schreibt nur den Schalter (setzeAutostart) und startet beim Portalstart die Brains mit gesetztem Schalter.
import { ladeRegistry, setzeAutostart } from "../registry.ts";
import type { Laufzeit } from "../laufzeit/supervisor.ts";
import type { Autostart } from "./handler.ts";

/** Schalter je Registry-Name; eine unlesbare Registry ergibt keinen Eintrag (Meldung über `melde`), nie einen Abbruch. */
export function autostartStand(registry: string, melde: (text: string) => void = console.error): Map<string, boolean> {
  try {
    return new Map(ladeRegistry(registry).brains.map((b) => [b.name, b.autostart === true]));
  } catch (fehler) {
    melde(`Registry nicht lesbar, kein Autostart: ${(fehler as Error).message}`);
    return new Map();
  }
}

export function registryAutostart(registry: string, melde?: (text: string) => void): Autostart {
  return {
    gesetzt: (name) => autostartStand(registry, melde).get(name),
    setze: (name, an) => setzeAutostart(name, an, registry),
  };
}

/** Startet alle Brains mit gesetztem Schalter, die die Laufzeit kennt; gibt deren Namen zurück. Alle anderen bleiben gestoppt. */
export function starteAutostart(laufzeit: Laufzeit, stand: Map<string, boolean>, bekannt: string[]): string[] {
  const namen = bekannt.filter((n) => stand.get(n) === true);
  for (const n of namen) laufzeit.starte(n);
  return namen;
}
