// Testhilfen: Einzige Nahtstelle ist ./brain. Jeder Test baut ein kleines Repo
// mit synthetischen Dateien in einem temporären Verzeichnis und ruft ./brain darin auf.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const BRAIN_CLI = fileURLToPath(new URL("../../brain", import.meta.url));

/** Ein vom Betriebssystem vergebener freier Port auf localhost; nie 39000 bis 39002 (Portal des Nutzers, AGENTS). */
export async function freierPort(): Promise<number> {
  for (;;) {
    const sonde = createServer();
    const port = await new Promise<number>((ok) =>
      sonde.listen(0, "127.0.0.1", () => ok((sonde.address() as { port: number }).port)),
    );
    await new Promise((ok) => sonde.close(ok));
    if (port < 39000 || port > 39002) return port;
  }
}

/** Frische Registry-Datei (noch nicht angelegt) in einem temporären Ordner: anlegen und einrichten tragen Brains
 * ein, und Tests schreiben nie in die echte Registry des Rechners (~/.config/brain-engine/registry.json). Jeder Aufruf bekommt eine
 * eigene, damit gleiche Ordnernamen nicht kollidieren; Tests, die über mehrere Aufrufe eine Registry brauchen,
 * geben BRAIN_REGISTRY ausdrücklich an. */
export const frischeRegistry = (): string => join(mkdtempSync(join(tmpdir(), "brain-test-registry-")), "registry.json");

export type Aufruf = { code: number; stdout: string; stderr: string };

/** Legt ein temporäres Repo mit den angegebenen Dateien (Pfad → Inhalt) an. */
export function neuesRepo(dateien: Record<string, string | Buffer> = {}): string {
  const wurzel = mkdtempSync(join(tmpdir(), "brain-test-"));
  mkdirSync(join(wurzel, "raw"));
  mkdirSync(join(wurzel, "content"));
  // Jedes Brain trägt seine Format-Version; ohne Konfiguration lehnt der CLI es ab (src/brain.ts).
  writeFileSync(join(wurzel, "brain-konfig.json"), '{\n  "format": 2\n}\n');
  schreibe(wurzel, dateien);
  return wurzel;
}

export function schreibe(wurzel: string, dateien: Record<string, string | Buffer>): void {
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    const ziel = join(wurzel, pfad);
    mkdirSync(dirname(ziel), { recursive: true });
    writeFileSync(ziel, inhalt);
  }
}

export function lies(wurzel: string, pfad: string): string {
  return readFileSync(join(wurzel, pfad), "utf8");
}

export function gibtEs(wurzel: string, pfad: string): boolean {
  return existsSync(join(wurzel, pfad));
}

/** Ruft ./brain im Repo `wurzel` auf. BRAIN_WURZEL pinnt die Wurzel: Ohne sie nimmt das Werkzeug im
 * Container das --workdir-Verzeichnis (das Repo mit dem Startskript) statt dieses Repos. */
export function brainCli(wurzel: string, ...argumente: string[]): Aufruf {
  return brainCliEnv(wurzel, {}, ...argumente);
}

/** Wie brainCli() mit zusätzlichen Umgebungsvariablen (z. B. eine eigene BRAIN_REGISTRY). */
export function brainCliEnv(wurzel: string, env: Record<string, string>, ...argumente: string[]): Aufruf {
  const r = spawnSync(BRAIN_CLI, argumente, {
    cwd: wurzel,
    encoding: "utf8",
    env: { ...process.env, BRAIN_REGISTRY: frischeRegistry(), BRAIN_WURZEL: wurzel, ...env },
  });
  return { code: r.status ?? -1, stdout: r.stdout, stderr: r.stderr };
}

/** Registriert alle Dateien unter raw/fassungen im Quellenregister: Quelle je Ordner (id = Ordnername, wie in Produktion), Fassung als Kopie mit Prüfsumme. */
export function registriereFassungen(wurzel: string): void {
  const fassungen = join(wurzel, "raw/fassungen");
  const quellen: unknown[] = [];
  if (existsSync(fassungen)) {
    for (const eintrag of readdirSync(fassungen, { withFileTypes: true })) {
      if (!eintrag.isDirectory()) continue;
      const ordner = join(fassungen, eintrag.name);
      const fassungenListe = readdirSync(ordner, { withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => {
          const datei = `raw/fassungen/${eintrag.name}/${d.name}`;
          return {
            pruefsumme: createHash("sha256")
              .update(readFileSync(join(ordner, d.name)))
              .digest("hex"),
            datei,
            erkannt: "2026-01-01T00:00:00.000Z",
            ablage: "kopie",
          };
        });
      quellen.push({ id: eintrag.name, pfad: `raw/fassungen/${eintrag.name}`, fassungen: fassungenListe });
    }
  }
  writeFileSync(join(wurzel, "raw/quellenregister.json"), JSON.stringify({ quellen }, null, 2) + "\n");
}

/** Wie brainCli(), erwartet Exit-Code 0 und JSON auf stdout. */
export function brainCliJson<T = unknown>(wurzel: string, ...argumente: string[]): T {
  const r = brainCli(wurzel, ...argumente);
  if (r.code !== 0) {
    throw new Error(`./brain ${argumente.join(" ")} → Exit-Code ${r.code}\n${r.stderr}${r.stdout}`);
  }
  return JSON.parse(r.stdout) as T;
}
