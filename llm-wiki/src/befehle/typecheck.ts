// ./brain typecheck [<pfad>]: prüft TypeScript mit tsc, ohne etwas zu erzeugen (ADR 0005, Nachtrag).
// Ohne Pfad: der Unterbau selbst (src und test, Einstellungen aus llm-wiki/tsconfig.json).
// Mit Pfad (Datei oder Ordner, relativ zur Wurzel): dieselben Einstellungen für diese Dateien.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Abbruch } from "../abbruch.ts";

const UNTERBAU = resolve(import.meta.dirname, "../..");

/** Führt tsc mit `-p <tsconfig>` aus und reicht dessen Ausgabe durch; liefert den Exit-Code. */
function tsc(tsconfig: string): number {
  const require = createRequire(import.meta.url);
  const bin = join(dirname(require.resolve("typescript/package.json")), "bin", "tsc");
  const r = spawnSync(process.execPath, [bin, "--project", tsconfig, "--pretty", "false"], { encoding: "utf8" });
  if (r.error) throw new Abbruch(`tsc ließ sich nicht starten: ${r.error.message}`, 3);
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr);
  return r.status ?? 3;
}

export function typecheck(wurzel: string, argumente: string[]): number {
  if (argumente.length > 1) throw new Abbruch(`Aufruf: ./brain typecheck [<pfad>]`);
  const [pfad] = argumente;
  if (pfad === undefined) return tsc(join(UNTERBAU, "tsconfig.json"));

  const ziel = resolve(wurzel, pfad);
  if (!existsSync(ziel)) throw new Abbruch(`Pfad nicht gefunden: ${pfad}`);
  const typen = dirname(dirname(createRequire(import.meta.url).resolve("@types/node/package.json")));
  const dateien = statSync(ziel).isDirectory() ? [`${ziel}/**/*.ts`] : [ziel];
  // Die Konfiguration liegt in einem temporären Ordner, damit nichts im Wiki entsteht.
  const ordner = mkdtempSync(join(tmpdir(), "wiki-typecheck-"));
  const konfig = join(ordner, "tsconfig.json");
  writeFileSync(
    konfig,
    JSON.stringify({
      extends: join(UNTERBAU, "tsconfig.json"),
      compilerOptions: { typeRoots: [typen] },
      include: dateien,
    }),
  );
  try {
    return tsc(konfig);
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
}
