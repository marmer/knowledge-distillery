// ./brain portal [--env]: schreibt die Konfiguration des Portal-Dienstes (ADR 0007, ADR 0009) nach
// .brain/portal/dienst.json (oder unter BRAIN_PORTAL_ORDNER; Port der Beispiel-Instanz: BRAIN_PORTAL_BEISPIELPORT) samt Quartz-Konfiguration je Brain und gibt den Container-Plan aus (JSON, mit --env als
// Shell-Zuweisungen). ./startBrainUI.sh führt ihn aus; Brain-Repos und diese Ordner werden nur lesend eingehängt.
// Die Seite rendert der Dienst im Container. Brains außerhalb des Versionsfensters erscheinen mit dem Grund aus
// oeffne() statt als Karte mit Knöpfen.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { akzent } from "../akzent.ts";
import { Abbruch } from "../abbruch.ts";
import { oeffne } from "../brain.ts";
import {
  mischeOberflaeche,
  quartzKonfiguration,
  shellText,
  shellZuweisungen,
  standardOberflaeche,
} from "../oberflaeche.ts";
import { BEISPIEL_NAME, beispielKarte, containerPlan, type PortalEintrag } from "../portal.ts";
import { BEISPIEL_PORT, ladeRegistryOderLeer, registryPfad } from "../registry.ts";
import { ENGINE } from "../wurzel.ts";

const BASIS = join(ENGINE, "brain-ui", "quartz.config.yaml");

/** BRAIN_PORTAL_BEISPIELPORT lenkt den festen Port der Beispiel-Instanz um (Wegwerf-Aufbauten, Tests); Standard 39001. */
function beispielPort(): number {
  const roh = process.env.BRAIN_PORTAL_BEISPIELPORT;
  if (!roh) return BEISPIEL_PORT;
  const port = /^\d+$/.test(roh) ? Number(roh) : 0;
  if (port < 1024 || port > 65535) {
    throw new Abbruch(`BRAIN_PORTAL_BEISPIELPORT muss ein Port von 1024 bis 65535 sein (war: ${roh}).`, 2);
  }
  return port;
}

export function portal(_wurzel: string, argumente: string[]): number {
  const env = argumente.includes("--env");
  if (argumente.some((a) => a !== "--env")) throw new Abbruch("Aufruf: ./brain portal [--env]");

  const registryBrains = ladeRegistryOderLeer().brains.map((eintrag): PortalEintrag => {
    const brain = oeffne(eintrag.wurzel, "lesen");
    if ("grund" in brain) return { name: eintrag.name, hinweis: brain.grund };
    if (eintrag.port === undefined) {
      return {
        name: eintrag.name,
        hinweis: `Kein Brain-Port in der Registry (./brain port ${eintrag.name} <port> weist einen zu).`,
      };
    }
    try {
      const o = mischeOberflaeche(standardOberflaeche(eintrag.name), brain.konfiguration);
      return { name: eintrag.name, titel: o.titel, port: eintrag.port, wurzel: eintrag.wurzel };
    } catch (error) {
      return { name: eintrag.name, hinweis: (error as Error).message };
    }
  });
  const port = beispielPort();
  const doppelt = registryBrains.find((e) => "port" in e && e.port === port);
  if (doppelt) {
    throw new Abbruch(`BRAIN_PORTAL_BEISPIELPORT ${port} ist schon der Brain-Port von ${doppelt.name} (Registry).`, 2);
  }
  const eintraege = [beispielKarte(join(ENGINE, "beispiele", "leitstand-sued"), port), ...registryBrains];

  // Der Dienst im Container liest nur diese Datei und die Quartz-Konfigurationen daneben.
  // BRAIN_PORTAL_ORDNER lenkt den Ausgabeort um (Wegwerf-Aufbau der Portal-Abnahme, tests/abnahme-portal.sh), damit ein
  // laufendes Portal, das .brain/portal des Klons einhängt, unberührt bleibt; der Launcher hängt den Ordner ein.
  const ordner = process.env.BRAIN_PORTAL_ORDNER || join(ENGINE, ".brain", "portal");
  const konfigOrdner = join(ordner, "konfig");
  mkdirSync(konfigOrdner, { recursive: true });
  const basis = readFileSync(BASIS, "utf8");
  const brains = eintraege.map((e) => {
    if ("hinweis" in e) return e;
    const konfiguration = join(konfigOrdner, `${e.name}.yaml`);
    // Titel und Styling aus der Brain-Konfiguration (die Beispiel-Instanz hat nur den Standard), Port aus der Registry
    const standard = standardOberflaeche(e.name);
    const brain = e.name === BEISPIEL_NAME ? undefined : oeffne(e.wurzel, "lesen");
    const mit = brain && !("grund" in brain) ? mischeOberflaeche(standard, brain.konfiguration) : standard;
    writeFileSync(
      konfiguration,
      quartzKonfiguration(basis, { ...mit, titel: e.titel, port: e.port, wsPort: e.port + 1 }),
    );
    return {
      name: e.name,
      titel: e.titel,
      port: e.port,
      inhalt: join(e.wurzel, "content"),
      konfiguration,
      akzent: akzent(e.name, mit.styling),
      // Startfrist des Supervisors je Brain (Default 120 s, #187); der Dienst reicht sie als startFristMs weiter.
      startFristSekunden: mit.startFristSekunden,
    };
  });
  const datei = join(ordner, "dienst.json");
  writeFileSync(datei, `${JSON.stringify({ brains }, null, 2)}\n`);

  const dienstQuelle = join(ENGINE, "llm-wiki");
  const plan = containerPlan(
    eintraege,
    ordner,
    undefined,
    dienstQuelle,
    existsSync(registryPfad()) ? registryPfad() : undefined,
  );
  if (env) {
    const feld = (werte: string[]) => ({ roh: `(${werte.map(shellText).join(" ")})` });
    console.log(
      shellZuweisungen({
        BRAIN_PORTAL_PORT: plan.portalPort,
        BRAIN_PORTAL_DIR: ordner,
        BRAIN_PORTAL_PLAN: plan.kennung,
        BRAIN_PORTAL_DIENST: join(dienstQuelle, "src", "dienst", "start.ts"),
        // docker-run-Argumente ohne den Portal-Port (den setzt das Startskript nach der Prüfung auf belegte Ports)
        BRAIN_PORTAL_ARGS: feld([
          ...plan.ports.flatMap((p) => ["--publish", `127.0.0.1:${p.port}:${p.port}`]),
          ...plan.mounts.flatMap((m) => ["--volume", `${m}:${m}:ro`]),
          // der Registry-Ordner schreibbar (nur der Schalter autostart schreibt dort, ADR 0009)
          ...plan.schreibbar.flatMap((m) => ["--volume", `${m}:${m}`]),
          ...Object.entries(plan.umgebung).flatMap(([k, v]) => ["--env", `${k}=${v}`]),
        ]),
        // „<port>=<name>“ je Brain-Port, für die Meldung bei belegtem Port
        BRAIN_PORTAL_BELEGUNG: feld(plan.ports.map((p) => `${p.port}=${p.name}`)),
      }),
    );
  } else {
    console.log(JSON.stringify({ port: plan.portalPort, datei, brains: eintraege.length - 1, plan }, null, 2));
  }
  return 0;
}
