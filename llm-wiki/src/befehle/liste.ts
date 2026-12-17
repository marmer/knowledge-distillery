// ./brain liste [--json]: die registrierten Brains mit Name, Titel, Port, Format und Wurzel (ADR 0007).
// Brains außerhalb des Versionsfensters (oder ohne gültige Konfiguration) erscheinen mit Hinweis.
import { existsSync } from "node:fs";
import { Abbruch } from "../abbruch.ts";
import { oeffne } from "../brain.ts";
import { mischeOberflaeche, standardOberflaeche } from "../oberflaeche.ts";
import { altPfad, istStandard, ladeRegistryOderLeer, registryPfad } from "../registry.ts";

type Zeile = { name: string; wurzel: string; titel?: string; port?: number; format?: number; hinweis?: string };

/** `alt`: Ort der Registry aus der Zeit vor ADR 0008 (Standard: im Engine-Klon); Tests nennen einen eigenen Ort. */
export function liste(_wurzel: string, argumente: string[], alt: string = altPfad()): number {
  const json = argumente.includes("--json");
  if (argumente.some((a) => a !== "--json")) throw new Abbruch("Aufruf: ./brain liste [--json]");

  if (istStandard() && !existsSync(registryPfad()) && existsSync(alt)) {
    console.error(
      `Hinweis: Registry am bisherigen Ort ${alt} gefunden. ./brain einrichten im Brain-Ordner übernimmt sie nach ${registryPfad()} (ADR 0008).`,
    );
  }
  const zeilen = ladeRegistryOderLeer().brains.map((eintrag): Zeile => {
    // Der Brain-Port steht in der Registry; ohne ihn weist die Zeile auf ./brain port hin (liste schreibt nie).
    const port = eintrag.port === undefined ? {} : { port: eintrag.port };
    const ohnePort = eintrag.port === undefined ? `kein Brain-Port: ./brain port ${eintrag.name} <port>` : undefined;
    const mit = (abgelehnt?: string) => {
      const hinweise = [abgelehnt, ohnePort].filter((h) => h !== undefined);
      return hinweise.length > 0 ? { hinweis: hinweise.join("; ") } : {};
    };
    const brain = oeffne(eintrag.wurzel, "lesen");
    if ("grund" in brain)
      return { name: eintrag.name, wurzel: eintrag.wurzel, ...port, ...mit(`abgelehnt: ${brain.grund}`) };
    try {
      const o = mischeOberflaeche(standardOberflaeche(eintrag.name), brain.konfiguration);
      return { name: eintrag.name, wurzel: eintrag.wurzel, titel: o.titel, ...port, format: brain.format, ...mit() };
    } catch (fehler) {
      return {
        name: eintrag.name,
        wurzel: eintrag.wurzel,
        ...port,
        format: brain.format,
        ...mit(`abgelehnt: ${(fehler as Error).message}`),
      };
    }
  });

  if (json) {
    console.log(JSON.stringify(zeilen, null, 2));
  } else if (zeilen.length === 0) {
    console.log("Keine Brains registriert. ./brain anlegen <zielpfad> oder ./brain einrichten trägt eines ein.");
  } else {
    const breite = (feld: (z: Zeile) => string) => Math.max(...zeilen.map((z) => feld(z).length));
    const wName = breite((z) => z.name);
    const wTitel = breite((z) => z.titel ?? "-");
    const wPort = breite((z) => String(z.port ?? "-"));
    const wFormat = breite((z) => String(z.format ?? "-"));
    for (const z of zeilen) {
      const rest = z.hinweis ? `${z.wurzel}  (${z.hinweis})` : z.wurzel;
      console.log(
        `${z.name.padEnd(wName)}  ${(z.titel ?? "-").padEnd(wTitel)}  ${String(z.port ?? "-").padEnd(wPort)}  ${String(z.format ?? "-").padEnd(wFormat)}  ${rest}`,
      );
    }
  }
  return 0;
}
