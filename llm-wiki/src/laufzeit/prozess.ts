// Echter Prozessstarter (Adapter am Seam Prozessstarter): startet einen Kindprozess in eigener Prozessgruppe, liest
// Stdout und Stderr zeilenweise ins Log, erkennt Bereitschaft (HTTP-Antwort oder Logzeile) und beendet die ganze
// Gruppe bei Stopp. Die PIDs führt der Starter selbst (das Image hat weder ps noch pkill). Quartz und ein Dummy-Skript
// in den Tests sind nur verschiedene Konfigurationen davon.
import { spawn } from "node:child_process";
import { request } from "node:http";
import type { Anschluss, BrainSpec, Prozess, ProzessHoerer, Prozessstarter } from "./supervisor.ts";

export type Bereitschaft = { art: "http"; pfad: string } | { art: "zeile"; muster: RegExp };

export type Kommando = {
  programm: string;
  argumente: string[];
  cwd?: string;
  umgebung?: Record<string, string>;
};

export type ProzessKonfiguration = {
  kommando(brain: BrainSpec, anschluss: Anschluss): Kommando;
  bereit: Bereitschaft;
  /** Läuft vor dem Start (z. B. Arbeitskopie anlegen); ein Fehler macht den Start zum Absturz mit dieser Ursache. */
  vorbereiten?(brain: BrainSpec): void;
  /** Wartezeit zwischen SIGTERM und SIGKILL. */
  beendenFristMs?: number;
};

function antwortet(port: number, pfad: string): Promise<boolean> {
  return new Promise((fertig) => {
    const anfrage = request({ host: "127.0.0.1", port, path: pfad, timeout: 1000 }, (antwort) => {
      antwort.resume();
      fertig((antwort.statusCode ?? 500) < 400);
    });
    anfrage.on("error", () => fertig(false));
    anfrage.on("timeout", () => {
      anfrage.destroy();
      fertig(false);
    });
    anfrage.end();
  });
}

export function prozessStarter(konfig: ProzessKonfiguration): Prozessstarter {
  return {
    starte(brain, anschluss, hoerer: ProzessHoerer): Prozess {
      konfig.vorbereiten?.(brain);
      const k = konfig.kommando(brain, anschluss);
      const kind = spawn(k.programm, k.argumente, {
        cwd: k.cwd,
        env: { ...process.env, ...k.umgebung },
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let beendet = false;
      let bereit = false;
      const meldeBereit = () => {
        if (bereit || beendet) return;
        bereit = true;
        hoerer.bereit();
      };
      const zeilen = (strom: NodeJS.ReadableStream) => {
        let rest = "";
        strom.setEncoding("utf8");
        strom.on("data", (stueck: string) => {
          const teile = (rest + stueck).split(/\r?\n/);
          rest = teile.pop() ?? "";
          for (const z of teile) {
            hoerer.zeile(z);
            if (konfig.bereit.art === "zeile" && konfig.bereit.muster.test(z)) meldeBereit();
          }
        });
      };
      zeilen(kind.stdout);
      zeilen(kind.stderr);

      let abfrage: NodeJS.Timeout | undefined;
      if (konfig.bereit.art === "http") {
        const pfad = konfig.bereit.pfad;
        const pruefe = async () => {
          if (beendet || bereit) return;
          if (await antwortet(anschluss.port, pfad)) meldeBereit();
          else if (!beendet && !bereit) abfrage = setTimeout(pruefe, 300);
        };
        abfrage = setTimeout(pruefe, 300);
      }

      kind.on("error", (fehler) => {
        if (beendet) return;
        beendet = true;
        clearTimeout(abfrage);
        hoerer.beendet(`Prozess nicht startbar: ${fehler.message}`);
      });
      kind.on("exit", (code, signal) => {
        if (beendet) return;
        beendet = true;
        clearTimeout(abfrage);
        const grund = signal ? `Prozess beendet durch Signal ${signal}` : `Prozess beendet mit Code ${code}`;
        // Die letzten Logzeilen (die Ursache) kommen oft nach dem Exit-Ereignis: erst melden, wenn die Ströme zu sind
        // (oder nach kurzer Frist, falls ein Enkelprozess sie offen hält).
        let gemeldet = false;
        const melde = () => {
          if (gemeldet) return;
          gemeldet = true;
          hoerer.beendet(grund);
        };
        kind.once("close", melde);
        setTimeout(melde, 200).unref();
      });

      const pid = kind.pid;
      return {
        beende() {
          clearTimeout(abfrage);
          if (beendet || pid === undefined) return;
          const an = (signal: NodeJS.Signals) => {
            try {
              process.kill(-pid, signal);
            } catch {
              // Gruppe ist schon weg
            }
          };
          an("SIGTERM");
          const hart = setTimeout(() => an("SIGKILL"), konfig.beendenFristMs ?? 5000);
          hart.unref();
          kind.once("exit", () => clearTimeout(hart));
        },
      };
    },
  };
}
