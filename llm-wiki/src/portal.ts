// Portal (ADR 0007, ADR 0009): Karten der Brains aus der Registry und Container-Plan des Portals. Reine Funktionen.
// Der Container-Plan bestimmt aus den Karten Ports, Mounts und Umgebung des Portal-Containers; ändert sich der Plan,
// erzeugt ./startBrainUI.sh den Container neu (Kennung). Die Seite selbst rendert der Portal-Dienst (dienst/seite.ts).
import { createHash } from "node:crypto";
import { dirname } from "node:path";
import { BEISPIEL_PORT, PORTAL_PORT } from "./registry.ts";

export { PORTAL_PORT };

export type PortalEintrag =
  /** Lesbares Brain: Oberfläche unter dem Brain-Port der Registry. */
  | { name: string; titel: string; port: number; wurzel: string }
  /** Nicht öffenbares Brain (z. B. Format außerhalb des Fensters): Hinweis statt Link. */
  | { name: string; hinweis: string };

/** Plan des Portal-Containers: veröffentlichte Ports (einzeln, nie ein Bereich), schreibgeschützte Mounts, Umgebung. */
export type ContainerPlan = {
  portalPort: number;
  /** Brain-Ports samt Beispiel-Instanz, aufsteigend; nur lesbare Brains mit Port. */
  ports: { name: string; port: number }[];
  /** Brain-Repos und Seitenordner, unter demselben Pfad wie auf dem Rechner, schreibgeschützt. */
  mounts: string[];
  /** Ordner der Registry, schreibbar eingehängt (nur für den Schalter autostart, ADR 0009); leer ohne Registry-Datei. */
  schreibbar: string[];
  umgebung: Record<string, string>;
  /** Hash über alles Obige ohne den Portal-Port: gleiche Kennung = Container muss nicht neu erzeugt werden. */
  kennung: string;
};

export const BEISPIEL_NAME = "leitstand-sued";

/** Die Beispiel-Instanz steht immer als feste Karte da, auch bei leerer Registry (Port 39001, für Wegwerf-Aufbauten umlenkbar). */
export const beispielKarte = (wurzel: string, port: number = BEISPIEL_PORT): PortalEintrag => ({
  name: BEISPIEL_NAME,
  titel: "Beispiel-Instanz (Leitstand Süd)",
  port,
  wurzel,
});

export function containerPlan(
  karten: PortalEintrag[],
  seitenOrdner: string,
  portalPort: number = PORTAL_PORT,
  /** Quellcode des Portal-Dienstes (llm-wiki/src der Engine), den der Container ausführt. */
  dienstQuelle?: string,
  /** Registry-Datei (absolut), wenn es sie gibt: ihr Ordner wird schreibbar eingehängt, BRAIN_REGISTRY zeigt darauf. */
  registryDatei?: string,
): ContainerPlan {
  const lesbar = karten.flatMap((k) => ("port" in k ? [k] : []));
  const ports = lesbar.map((k) => ({ name: k.name, port: k.port })).sort((a, b) => a.port - b.port);
  const mounts = [
    ...new Set([...lesbar.map((k) => k.wurzel), seitenOrdner, ...(dienstQuelle ? [dienstQuelle] : [])]),
  ].sort((a, b) => a.localeCompare(b));
  const schreibbar = registryDatei ? [dirname(registryDatei)] : [];
  const umgebung = {
    BRAIN_PORTAL_BRAINS: ports.map((p) => `${p.name}=${p.port}`).join(","),
    ...(registryDatei ? { BRAIN_REGISTRY: registryDatei } : {}),
  };
  const kennung = createHash("sha256")
    .update(JSON.stringify({ ports, mounts, umgebung, ...(schreibbar.length ? { schreibbar } : {}) }))
    .digest("hex")
    .slice(0, 12);
  return { portalPort, ports, mounts, schreibbar, umgebung, kennung };
}
