// Einstieg des Portal-Dienstes im Portal-Container (ADR 0009): liest die Konfiguration, die ./brain portal schreibt,
// baut Laufzeit, Zugriffsschutz, Handler und HTTP-Server und hält die Brain-Ports. Umgebung: BRAIN_PORTAL_PORT
// (Portalport, innen wie außen derselbe), BRAIN_PORTAL_BIND (Standard 127.0.0.1; im Container 0.0.0.0, veröffentlicht
// wird nur auf 127.0.0.1 des Rechners), BRAIN_PORTAL_KONFIG (Pfad der Dienst-Konfiguration).
import { readFileSync } from "node:fs";
import { dateisystemWaechter } from "../laufzeit/dateisystem.ts";
import { quartzStarter } from "../laufzeit/quartz.ts";
import { erzeugeLaufzeit } from "../laufzeit/supervisor.ts";
import { autostartStand, registryAutostart, starteAutostart } from "./autostart.ts";
import { erzeugeHandler } from "./handler.ts";
import type { Akzent } from "../akzent.ts";
import type { Karte } from "./seite.ts";
import { erzeugeBrainProxy } from "./proxy.ts";
import { httpServer } from "./server.ts";
import { registryPfad } from "../registry.ts";
import { erzeugeZugriffsschutz } from "./zugriffsschutz.ts";

export type DienstKonfiguration = {
  brains: (
    | {
        name: string;
        titel: string;
        port: number;
        inhalt: string;
        konfiguration: string;
        akzent?: Akzent;
        /** Startfrist des Supervisors für dieses Brain in Sekunden (aus oberflaeche.startFristSekunden, #187). */
        startFristSekunden?: number;
      }
    | { name: string; hinweis: string }
  )[];
};

const portal = Number(process.env.BRAIN_PORTAL_PORT);
const bind = process.env.BRAIN_PORTAL_BIND ?? "127.0.0.1";
const konfigPfad = process.env.BRAIN_PORTAL_KONFIG;
if (!Number.isInteger(portal) || !konfigPfad) {
  console.error("BRAIN_PORTAL_PORT und BRAIN_PORTAL_KONFIG müssen gesetzt sein.");
  process.exit(2);
}
const konfig = JSON.parse(readFileSync(konfigPfad, "utf8")) as DienstKonfiguration;
const lesbar = konfig.brains.flatMap((b) => ("hinweis" in b ? [] : [b]));
const karten: Karte[] = konfig.brains.map((b) =>
  "hinweis" in b ? b : { name: b.name, titel: b.titel, port: b.port, akzent: b.akzent },
);

const laufzeit = erzeugeLaufzeit({
  brains: lesbar.map((b) => ({
    name: b.name,
    inhalt: b.inhalt,
    konfiguration: b.konfiguration,
    ...(b.startFristSekunden === undefined ? {} : { startFristMs: b.startFristSekunden * 1000 }),
  })),
  starter: quartzStarter({
    baum: process.env.BRAIN_QUARTZ_BAUM ?? "/usr/src/app",
    arbeit: process.env.BRAIN_ARBEIT ?? "/work",
  }),
  waechter: dateisystemWaechter,
});

// Autostart (ADR 0009): Die Registry ist die Quelle, gelesen beim Start und bei jedem Seitenaufruf; so gilt ein im Portal
// gesetzter Schalter auch nach einem Neustart des Containers. Ohne BRAIN_REGISTRY (oder bei unlesbarer Datei) gibt es
// keinen Schalter und keinen Autostart; geschrieben wird nur der Schalter, über setzeAutostart.
const registry = process.env.BRAIN_REGISTRY ? registryPfad() : undefined;
const autostart = registry ? registryAutostart(registry) : undefined;
const server = httpServer(erzeugeHandler({ karten, laufzeit, schutz: erzeugeZugriffsschutz(portal), autostart }));
const tore = lesbar.map((b) => ({
  b,
  tor: erzeugeBrainProxy({ karte: { name: b.name, titel: b.titel, port: b.port }, laufzeit, portalPort: portal }),
}));

server.listen(portal, bind, () => console.log(`Portal bereit auf ${bind}:${portal}`));
for (const { b, tor } of tore) {
  tor.on("error", (f) => console.error(`Brain-Port ${b.port} (${b.name}): ${f.message}`));
  tor.listen(b.port, bind);
}

// Brains mit autostart in der Registry starten mit dem Portal; alle anderen starten erst beim Öffnen.
if (registry) {
  const namen = starteAutostart(
    laufzeit,
    autostartStand(registry),
    lesbar.map((b) => b.name),
  );
  if (namen.length) console.log(`Autostart: ${namen.join(", ")}`);
}

// Das Ende des Containers (docker stop) beendet das Portal und mit ihm die Brains, die als seine Kindprozesse laufen.
const beende = () => {
  laufzeit.stoppeAlle();
  setTimeout(() => process.exit(0), 300);
};
process.on("SIGTERM", beende);
process.on("SIGINT", beende);
