// Die Completion (llm-wiki/launcher/brain-completion.bash) bleibt mit der Befehlstabelle und dem usage-Text von ./brain deckungsgleich.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { befehle } from "../src/befehlstabelle.ts";
import { katalog } from "../src/skills.ts";
import { registriere, setzeAutostart } from "../src/registry.ts";
import { BRAIN_CLI } from "./hilfen.ts";

const SKRIPT = fileURLToPath(new URL("../launcher/brain-completion.bash", import.meta.url));
const text = readFileSync(SKRIPT, "utf8");
const code = text
  .split("\n")
  .filter((z) => !z.trimStart().startsWith("#"))
  .join("\n");

// „test“ und „sicherheit“ erledigt das Startskript selbst (Hostteil und Container-Zweig), sie stehen deshalb nicht in der Tabelle.
const NUR_IM_STARTSKRIPT = ["test", "sicherheit"];

test("Befehlsliste der Completion == Schlüssel der Befehlstabelle (plus test)", () => {
  const liste = /_brain_befehle="([^"]*)"/.exec(code)?.[1];
  assert.ok(liste, "_brain_befehle fehlt im Skript");
  assert.deepEqual(liste.split(/\s+/).filter(Boolean).sort(), [...Object.keys(befehle), ...NUR_IM_STARTSKRIPT].sort());
});

test("jede Option der Completion steht im usage-Text von ./brain", () => {
  const hilfe = spawnSync(BRAIN_CLI, ["--help"], {
    encoding: "utf8",
    env: { ...process.env, BRAIN_IM_CONTAINER: "1" },
  });
  assert.equal(hilfe.status, 0, hilfe.stderr);
  const optionen = new Set(code.match(/--[a-z][a-z-]*/g));
  assert.ok(optionen.size > 0);
  for (const option of optionen)
    assert.match(hilfe.stdout, new RegExp(`${option}(?![a-z-])`), `${option} fehlt im usage-Text`);
});

test("Kopfzeile nennt die Version der Completion", () => {
  assert.match(text, /^# brain-completion-version: \d+$/m);
});

test("skill <TAB> liefert genau den Katalog der Engine", () => {
  const leer = mkdtempSync(join(tmpdir(), "brain-completion-"));
  const r = spawnSync(
    "bash",
    [
      "-c",
      `source '${SKRIPT}'; COMP_WORDS=(brain skill ''); COMP_CWORD=2; _brain_completion; printf '%s\\n' "\${COMPREPLY[@]}"`,
    ],
    {
      encoding: "utf8",
      cwd: leer,
      env: { ...process.env, BRAIN_COMPLETION_ENGINE_SKILLS: fileURLToPath(new URL("../skills", import.meta.url)) },
    },
  );
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.split("\n").filter(Boolean).sort(), katalog());
});

function completionFuer(worte: string, env: NodeJS.ProcessEnv, cwd: string) {
  return spawnSync(
    "bash",
    [
      "-c",
      `source '${SKRIPT}'; COMP_WORDS=(${worte}); COMP_CWORD=2; _brain_completion; printf '%s\\n' "\${COMPREPLY[@]}"`,
    ],
    { encoding: "utf8", cwd, env },
  );
}

test("ui <TAB> liefert genau die Namen, die die Engine in die Registry schreibt", () => {
  const dir = mkdtempSync(join(tmpdir(), "brain-completion-"));
  const registry = join(dir, "registry.json");
  const alt = process.env.BRAIN_REGISTRY;
  process.env.BRAIN_REGISTRY = registry;
  try {
    for (const name of ["alpha", "beta-2"]) {
      const wurzel = join(dir, name);
      mkdirSync(wurzel);
      registriere(wurzel, name, false, join(dir, "keine-alt.json"));
    }
    setzeAutostart("alpha", true);
  } finally {
    if (alt === undefined) delete process.env.BRAIN_REGISTRY;
    else process.env.BRAIN_REGISTRY = alt;
  }
  const r = completionFuer("brain ui ''", { ...process.env, BRAIN_REGISTRY: registry }, dir);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.split("\n").filter(Boolean).sort(), ["alpha", "beta-2"]);
  const leer = completionFuer("brain ui ''", { ...process.env, BRAIN_REGISTRY: join(dir, "fehlt.json") }, dir);
  assert.equal(leer.status, 0, leer.stderr);
  assert.equal(leer.stdout.trim(), "");
});

test("compgen erscheint nur in den erwarteten Aufrufformen (Allowlist, jedes Vorkommen)", () => {
  // Backslash-Fortsetzungen zusammenziehen, damit mehrzeilige Aufrufe erkannt werden.
  const normal = code.replace(/\\\s*\n/g, " ");
  const zeilen = normal.split("\n");
  const hinweis =
    "Grund: In compgen -W landet der Wert als Wortliste in einer Shell-Auswertung; Ordner- oder Registernamen " +
    "könnten dort Befehle einschleusen (Befehlsinjektion, Spec #406, !516). Bekommt der neue Aufruf nur feste " +
    "Werte, die Allowlist `erlaubt` in diesem Test um genau diese Form erweitern.";
  // Erlaubte Aufrufe: die statische Befehlsliste, die feste Optionstabelle (-W) und die Dateivervollständigung (-f).
  // $befehl ist in der Optionstabelle zulässig, weil _brain_optionen nur feste Literale ausgibt (Rumpf wird unten
  // geprüft); der Wert landet nie als Ordner- oder Registername in der Wortliste. Die Form ist am Ende verankert.
  const erlaubt =
    /compgen\s+(?:-W\s+"\$_brain_befehle"|-W\s+"\$\(_brain_optionen "\$befehl"\)"|-f)\s+--\s+"\$cur"(?=\s*(?:$|[)|;&]))/;
  const erlaubtG = new RegExp(erlaubt.source, "g");
  const vorkommen = normal.match(/\bcompgen\b/g)?.length ?? 0;
  assert.ok(vorkommen >= 3, "compgen fehlt im Skript: die Prüfung liefe leer");
  const fehler: string[] = [];
  zeilen.forEach((z, i) => {
    const n = z.match(/\bcompgen\b/g)?.length ?? 0;
    const t = z.match(erlaubtG)?.length ?? 0;
    if (n !== t) fehler.push(`  Zeile ${i + 1} (nach Zusammenziehen von Fortsetzungen): ${z.trim()}`);
  });
  assert.deepEqual(fehler, [], `compgen in nicht erlaubter Form:\n${fehler.join("\n")}\n${hinweis}`);
  const rest = normal.replace(erlaubtG, "");
  // Die Befehlsliste wird nur als reines Literal zugewiesen, sonst stünde eine Indirektion in der Wortliste.
  const zuweisungen = normal.match(/\b_brain_befehle\+?=/g) ?? [];
  const literale = normal.match(/\b_brain_befehle\+?="[^"$`\\]*"/g) ?? [];
  assert.ok(zuweisungen.length >= 1, "_brain_befehle fehlt im Skript");
  assert.equal(literale.length, zuweisungen.length, "_brain_befehle wird nicht als reines Literal zugewiesen");
  const ohneZuweisung = rest.replace(/\b_brain_befehle\+?="[^"$`\\]*"/g, "");
  assert.doesNotMatch(ohneZuweisung, /_brain_befehle/, "_brain_befehle wird außerhalb der erlaubten Wortliste genutzt");
});

test("_brain_optionen gibt nur feste Literale aus (nur case/esac/echo, keine Expansion)", () => {
  const start = code.indexOf("_brain_optionen() {");
  assert.ok(start >= 0, "_brain_optionen fehlt im Skript");
  const ende = code.indexOf("\n}", start);
  assert.ok(ende > start, "Ende von _brain_optionen nicht gefunden");
  const rumpf = code.slice(start, ende).split("\n").slice(1);
  const fehler: string[] = [];
  for (const z of rumpf) {
    const t = z.trim();
    if (t === "") continue;
    const ok =
      t === 'case "$1" in' || t === "esac" || /^[a-z0-9-]+(?: \| [a-z0-9-]+)*\) echo "[a-z0-9 -]*" ;;$/.test(t);
    if (!ok) fehler.push(`  ${t}`);
  }
  assert.deepEqual(
    fehler,
    [],
    `_brain_optionen enthält mehr als case/esac/echo mit Literalen (Befehlsinjektion über compgen -W möglich, Spec #406):\n${fehler.join("\n")}\nNur feste Wörter ausgeben oder diese Prüfung bewusst erweitern.`,
  );
});
