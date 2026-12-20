// Oberflächen-Konfiguration je Brain (ADR 0007): mischt den Engine-Standard mit dem Abschnitt „oberflaeche“
// der Brain-Konfiguration (Titel, Port, Styling, Startfrist des Portal-Supervisors). Reine Funktionen; die
// Oberfläche selbst bleibt rein lesend.
import { parse, stringify } from "yaml";

export type Oberflaeche = {
  titel: string;
  port: number;
  /** Port der Live-Reload-Verbindung; folgt dem Port, damit mehrere Oberflächen parallel laufen. */
  wsPort: number;
  /** Überschreibungen der Quartz-Konfiguration (z. B. theme), tief in die Basis gemischt. */
  styling: Record<string, unknown>;
  /** Wie lange der Portal-Supervisor auf die Bereitschaft des Starts wartet, bis er ihn killt (Sekunden). */
  startFristSekunden: number;
};

export const STANDARD_PORT = 39080;
export const STANDARD_WS_PORT = 3001;
/** Standard-Startfrist des Supervisors: 120 s; große Brains brauchen mehr und setzen `oberflaeche.startFristSekunden`. */
export const STANDARD_STARTFRIST_SEKUNDEN = 120;

/** Standard-Oberfläche der Engine für ein Brain mit diesem Titel; die Brain-Konfiguration überschreibt sie. */
export const standardOberflaeche = (titel: string): Oberflaeche => ({
  titel,
  port: STANDARD_PORT,
  wsPort: STANDARD_WS_PORT,
  styling: {},
  startFristSekunden: STANDARD_STARTFRIST_SEKUNDEN,
});

/** Ersetzt ein Hochkomma im Shell-Text: Quotierung schließen, Hochkomma literal setzen, wieder öffnen. */
const SHELL_HOCHKOMMA = String.raw`'\''`;

export const shellText = (text: string) => `'${text.replaceAll("'", SHELL_HOCHKOMMA)}'`;

/** Wert einer Shell-Zuweisung, der ungequotet bleibt (nur für Werte aus einem festen Zeichensatz). */
export type Roh = { roh: string };

/** Shell-Zuweisungen (eine je Zeile) für die Ausgabe mit --env; Texte werden gequotet, Zahlen und `Roh` nicht. */
export function shellZuweisungen(werte: Record<string, string | number | Roh>): string {
  const wert = (w: string | number | Roh) => {
    if (typeof w === "number") return w;
    if (typeof w === "string") return shellText(w);
    return w.roh;
  };
  return Object.entries(werte)
    .map(([name, w]) => `${name}=${wert(w)}`)
    .join("\n");
}

const istObjekt = (wert: unknown): wert is Record<string, unknown> =>
  typeof wert === "object" && wert !== null && !Array.isArray(wert);

function portWert(wert: unknown, feld: string): number {
  if (typeof wert !== "number" || !Number.isInteger(wert) || wert < 1024 || wert > 65535) {
    throw new Error(`oberflaeche.${feld}: ganze Zahl von 1024 bis 65535 erwartet.`);
  }
  return wert;
}

function fristWert(wert: unknown): number {
  if (typeof wert !== "number" || !Number.isInteger(wert) || wert < 1 || wert > 86400) {
    throw new Error("oberflaeche.startFristSekunden: ganze Zahl von 1 bis 86400 (ein Tag) erwartet.");
  }
  return wert;
}

/** Engine-Standard + Konfiguration des Brains → Oberflächen-Konfiguration. Wirft bei ungültigen Angaben. */
export function mischeOberflaeche(standard: Oberflaeche, konfiguration: Record<string, unknown>): Oberflaeche {
  const roh = konfiguration.oberflaeche;
  if (roh === undefined) return { ...standard };
  if (!istObjekt(roh)) throw new Error("oberflaeche: Objekt erwartet.");
  let titel = standard.titel;
  if (roh.titel !== undefined) {
    if (typeof roh.titel !== "string" || roh.titel.trim() === "") {
      throw new Error("oberflaeche.titel: nichtleerer Text erwartet.");
    }
    titel = roh.titel;
  }
  let port = standard.port;
  let wsPort = standard.wsPort;
  if (roh.port !== undefined) {
    port = portWert(roh.port, "port");
    wsPort = port + 1000 > 65535 ? port - 1000 : port + 1000;
  }
  if (roh.wsPort !== undefined) wsPort = portWert(roh.wsPort, "wsPort");
  let styling = standard.styling;
  if (roh.styling !== undefined) {
    if (!istObjekt(roh.styling)) throw new Error("oberflaeche.styling: Objekt erwartet.");
    styling = tiefGemischt(standard.styling, roh.styling);
  }
  let startFristSekunden = standard.startFristSekunden;
  if (roh.startFristSekunden !== undefined) startFristSekunden = fristWert(roh.startFristSekunden);
  return { titel, port, wsPort, styling, startFristSekunden };
}

function tiefGemischt(basis: Record<string, unknown>, zusatz: Record<string, unknown>): Record<string, unknown> {
  const ergebnis: Record<string, unknown> = { ...basis };
  for (const [schluessel, wert] of Object.entries(zusatz)) {
    const alt = ergebnis[schluessel];
    ergebnis[schluessel] = istObjekt(alt) && istObjekt(wert) ? tiefGemischt(alt, wert) : wert;
  }
  return ergebnis;
}

/** Quartz-Konfiguration (YAML-Text der Engine-Basis) + Oberfläche → YAML-Text für dieses Brain. */
export function quartzKonfiguration(basis: string, oberflaeche: Oberflaeche): string {
  const doc = parse(basis) as Record<string, unknown>;
  const konfig = istObjekt(doc.configuration) ? doc.configuration : {};
  konfig.pageTitle = oberflaeche.titel;
  konfig.baseUrl = `localhost:${oberflaeche.port}`;
  doc.configuration = tiefGemischt(konfig, oberflaeche.styling);
  return `# Erzeugt von ./brain ui; nicht von Hand ändern (Basis: brain-ui/quartz.config.yaml, Brain-Konfiguration).\n${stringify(doc)}`;
}
