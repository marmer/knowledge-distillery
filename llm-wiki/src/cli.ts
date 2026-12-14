// Einstieg der Werkzeug-CLI. Wird ausschließlich über ./brain (im Container) aufgerufen.
// Jeder Befehl liegt in befehle/<name>.ts und liefert seinen Exit-Code.
import { Abbruch } from "./abbruch.ts";
import { type Modus, oeffne } from "./brain.ts";
import { stelleFelderEin } from "./felder.ts";
import { befehle, LESEND, OHNE_BRAIN } from "./befehlstabelle.ts";
import { brainWurzel } from "./wurzel.ts";

const modus = (name: string): Modus => (LESEND.has(name) ? "lesen" : "schreiben");

const [name, ...argumente] = process.argv.slice(2);
// --help/-h nach dem Befehl zeigt einen Hinweis auf die Hilfe, statt den Befehl damit auszuführen:
// `./brain protokoll --help` hätte sonst einen Junk-Eintrag „--help“ angelegt (Retro 2026-12-10).
if (argumente[0] === "--help" || argumente[0] === "-h") {
  console.log(`Aufruf: ./brain ${name} [argumente]; Hilfe zu allen Befehlen: ./brain --help`);
  process.exit(0);
}
const befehl = befehle[name ?? ""];
if (!befehl) {
  console.error(`Unbekannter Befehl: ${name ?? "(keiner)"}. Hilfe: ./brain --help`);
  process.exit(2);
}

try {
  const wurzel = brainWurzel();
  if (!OHNE_BRAIN.has(name ?? "")) {
    const brain = oeffne(wurzel, modus(name ?? ""));
    if ("grund" in brain) throw new Abbruch(`Brain abgelehnt: ${brain.grund}`, 1);
    stelleFelderEin(brain.format);
  }
  process.exitCode = await befehl(wurzel, argumente);
} catch (fehler) {
  if (!(fehler instanceof Abbruch)) throw fehler;
  console.error(fehler.message);
  process.exitCode = fehler.code;
}
