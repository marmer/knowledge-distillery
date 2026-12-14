// Gestufte Indizes (Schema, „Indizes“): Grenze auf der Ziel-Seite, Aufteilung durch aufbereiten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { gibtEs, lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

function seite(title: string, type = "komponente", extra = "", text = "Text."): string {
  return `---
type: ${type}
title: ${title}
description: Beschreibung von ${title}
sources: []
${extra}generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${text}
`;
}

function ziel(grenze?: unknown): string {
  const feld = grenze === undefined ? "" : `x-brain-index-grenze: ${JSON.stringify(grenze)}\n`;
  return seite("Ziel", "ziel", `x-brain-ziel-stand: 1\n${feld}`);
}

const NAMEN = [
  "Anton",
  "Berta",
  "Cäsar",
  "Dora",
  "Emil",
  "Fritz",
  "Gustav",
  "Heinrich",
  "Ida",
  "Julius",
  "Kaufmann",
  "Ludwig",
];

function bereich(namen: string[], ordner = "komponenten", typ = "komponente"): Record<string, string> {
  return Object.fromEntries(namen.map((n, i) => [`content/${ordner}/k${i}.md`, seite(n, typ)]));
}

function frontmatter(text: string): Record<string, unknown> {
  return parse(text.split("---\n")[1]) as Record<string, unknown>;
}

function eintraege(text: string): string[] {
  return text.split("\n").filter((z) => z.startsWith("* ["));
}

function teilIndizes(repo: string, ordner = "komponenten"): string[] {
  const basis = join(repo, "content", ordner);
  return readdirSync(basis, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith("index-"))
    .map((e) => `content/${ordner}/${e.name}/index.md`)
    .sort();
}

function befunde(repo: string): { regel: string; datei: string; meldung: string }[] {
  const r = brainCli(repo, "pruefen");
  return JSON.parse(r.stdout);
}

test("Bereich über der Grenze → Unter-Indizes, Bereichs-Index verweist darauf, alle Seiten genau einmal, alphabetisch", () => {
  const repo = neuesRepo({ "content/ziel.md": ziel(5), ...bereich(NAMEN) });

  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  const teile = teilIndizes(repo);
  assert.ok(teile.length >= 3, teile.join());
  const bereichIndex = lies(repo, "content/komponenten/index.md");
  assert.equal(eintraege(bereichIndex).length, teile.length);
  for (const t of teile) assert.ok(bereichIndex.includes(`](/${t.slice("content/".length)})`), t);
  assert.equal(bereichIndex.includes("/komponenten/k"), false);

  const alle: string[] = [];
  for (const t of teile) {
    const text = lies(repo, t);
    const e = eintraege(text);
    assert.ok(e.length <= 5 && e.length >= 1);
    const fm = frontmatter(text);
    assert.ok(fm.title && fm.description);
    assert.equal(fm.okf_version, undefined);
    alle.push(...e.map((z) => /\[(.*?)\]/.exec(z)![1]));
  }
  assert.deepEqual(
    alle,
    [...NAMEN].sort((a, b) => a.localeCompare(b, "de")),
  );
  assert.match(lies(repo, "content/index.md"), /\(\/komponenten\/index\.md\)/);
});

test("gestufte Indizes: pruefen und hinweise leer, aufbereiten ist stabil", () => {
  const namen = ["Anton", "Berta", "Cäsar", "Dora", "Emil", "Fritz", "Gustav"];
  const dateien: Record<string, string> = { "content/ziel.md": ziel(3) };
  namen.forEach((n, i) => {
    dateien[`content/komponenten/k${i}.md`] = seite(
      n,
      "komponente",
      "",
      `Siehe [nächste](/komponenten/k${(i + 1) % namen.length}.md).`,
    );
  });
  const repo = neuesRepo(dateien);
  brainCli(repo, "aufbereiten");
  assert.ok(teilIndizes(repo).length >= 2);

  assert.deepEqual(befunde(repo), []);
  assert.equal(brainCli(repo, "pruefen").code, 0);
  assert.deepEqual(JSON.parse(brainCli(repo, "hinweise").stdout), []);
  assert.deepEqual(brainCliJson(repo, "aufbereiten"), []);
});

test("Standard-Grenze 100: 100 Seiten ungeteilt, 101 geteilt", () => {
  const namen = (n: number) => Array.from({ length: n }, (_, i) => `Seite ${String(i).padStart(3, "0")}`);
  const klein = neuesRepo(bereich(namen(100)));
  brainCli(klein, "aufbereiten");
  assert.deepEqual(teilIndizes(klein), []);
  assert.equal(eintraege(lies(klein, "content/komponenten/index.md")).length, 100);

  const gross = neuesRepo(bereich(namen(101)));
  assert.equal(brainCli(gross, "aufbereiten").code, 0);
  assert.ok(teilIndizes(gross).length >= 2);
  assert.deepEqual(befunde(gross), []);
});

test("Schrumpft der Bereich, verschwinden die Unter-Indizes; wächst er, entstehen sie neu; kein Altbestand", () => {
  const repo = neuesRepo({ "content/ziel.md": ziel(5), ...bereich(NAMEN) });
  brainCli(repo, "aufbereiten");
  const vorher = teilIndizes(repo);
  assert.ok(vorher.length >= 3);

  schreibe(repo, { "content/ziel.md": ziel(100) });
  assert.ok(befunde(repo).some((b) => b.regel === "index-aktuell" && vorher.includes(b.datei)));

  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  assert.deepEqual(teilIndizes(repo), []);
  for (const t of vorher) assert.equal(existsSync(join(repo, t.replace(/\/index\.md$/, ""))), false, t);
  assert.equal(eintraege(lies(repo, "content/komponenten/index.md")).length, NAMEN.length);
  assert.deepEqual(befunde(repo), []);

  schreibe(repo, { "content/ziel.md": ziel(5) });
  brainCli(repo, "aufbereiten");
  assert.deepEqual(teilIndizes(repo), vorher);
  assert.deepEqual(befunde(repo), []);
});

test("Unterordner bleiben im Bereichs-Index, nur die Seiten werden aufgeteilt", () => {
  const repo = neuesRepo({
    "content/ziel.md": ziel(3),
    ...bereich(["Anton", "Berta", "Cäsar", "Dora", "Emil"], "prozesse", "prozess"),
    "content/prozesse/alt/x.md": seite("Alt-X", "prozess"),
  });
  brainCli(repo, "aufbereiten");
  const index = lies(repo, "content/prozesse/index.md");
  assert.match(index, /\(\/prozesse\/alt\/index\.md\)/);
  assert.ok(teilIndizes(repo, "prozesse").length >= 2);
  assert.deepEqual(befunde(repo), []);
});

test("viele Titel mit gleichem Anfangsbuchstaben → feinere Bereiche, Namen eindeutig", () => {
  const namen = Array.from({ length: 30 }, (_, i) => `Antrag ${String.fromCharCode(97 + (i % 26))}${i}`);
  const repo = neuesRepo({ "content/ziel.md": ziel(5), ...bereich(namen) });
  brainCli(repo, "aufbereiten");
  const teile = teilIndizes(repo);
  assert.equal(new Set(teile).size, teile.length);
  for (const t of teile) assert.ok(eintraege(lies(repo, t)).length <= 5, t);
  assert.equal(
    teile.reduce((s, t) => s + eintraege(lies(repo, t)).length, 0),
    30,
  );
  assert.deepEqual(befunde(repo), []);
});

test("identische Titel → trotzdem geteilt, Namen eindeutig, stabil", () => {
  const repo = neuesRepo({ "content/ziel.md": ziel(3), ...bereich(Array(10).fill("Gleich")) });
  brainCli(repo, "aufbereiten");
  const teile = teilIndizes(repo);
  assert.equal(new Set(teile).size, teile.length);
  assert.ok(teile.length >= 4);
  assert.deepEqual(befunde(repo), []);
  assert.deepEqual(brainCliJson(repo, "aufbereiten"), []);
});

test("Titel mit Ziffern, Sonderzeichen und Umlauten landen in gültigen Unter-Indizes", () => {
  const repo = neuesRepo({
    "content/ziel.md": ziel(2),
    ...bereich(["1. Schritt", "2. Schritt", "(Anhang)", "Ärger", "Östlich", "Üben", "Zebra", "Ähre"]),
  });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  assert.deepEqual(befunde(repo), []);
});

test("ungültige Grenze auf der Ziel-Seite → Befund index-grenze, aufbereiten nimmt den Standard", () => {
  for (const wert of ["abc", 1, 2.5, 0, -3, "5"]) {
    const repo = neuesRepo({ "content/ziel.md": ziel(wert), ...bereich(NAMEN) });
    assert.equal(brainCli(repo, "aufbereiten").code, 0);
    assert.deepEqual(teilIndizes(repo), [], String(wert));
    const b = befunde(repo).filter((x) => x.regel === "index-grenze");
    assert.equal(b.length, 1, String(wert));
    assert.equal(b[0].datei, "content/ziel.md");
    assert.match(b[0].meldung, /x-brain-index-grenze/);
  }
});

test("gültige oder fehlende Grenze → kein Befund", () => {
  for (const wert of [undefined, 2, 100, 5000]) {
    const repo = neuesRepo({ "content/ziel.md": ziel(wert) });
    brainCli(repo, "aufbereiten");
    assert.deepEqual(befunde(repo), [], String(wert));
  }
});

type K = {
  seiten: number;
  navigation: { groessterIndex: string; eintraege: number; grenze: number; sucheNoetig: boolean; unterIndizes: number };
};

test("kennzahlen nutzt die Grenze der Ziel-Seite; nach der Aufteilung reicht die Navigation", () => {
  const repo = neuesRepo({ "content/ziel.md": ziel(5), ...bereich(NAMEN) });
  brainCli(repo, "aufbereiten");
  const k = brainCliJson<K>(repo, "kennzahlen");
  assert.equal(k.navigation.grenze, 5);
  assert.equal(k.navigation.sucheNoetig, false);
  assert.ok(k.navigation.eintraege <= 5);
  assert.equal(k.navigation.unterIndizes, teilIndizes(repo).length);
});

test("kennzahlen: Suche nötig, wenn selbst die Stufung die Grenze überschreitet", () => {
  const repo = neuesRepo({ "content/ziel.md": ziel(2), ...bereich(NAMEN) });
  const k = brainCliJson<K>(repo, "kennzahlen");
  assert.equal(k.navigation.grenze, 2);
  assert.equal(k.navigation.sucheNoetig, true);
});

test("kennzahlen ohne Ziel-Seite: Standard 100", () => {
  const repo = neuesRepo(bereich(NAMEN));
  assert.equal(brainCliJson<K>(repo, "kennzahlen").navigation.grenze, 100);
});

test("Unter-Index ist keine Inhaltsseite: nicht verwaist, nicht im Prüfkorb, zählt nicht als Seite", () => {
  const repo = neuesRepo({ "content/ziel.md": ziel(5), ...bereich(NAMEN) });
  brainCli(repo, "aufbereiten");
  assert.equal(brainCliJson<K>(repo, "kennzahlen").seiten, NAMEN.length + 2); // + Ziel, Prüfkorb
  assert.ok(gibtEs(repo, "content/pruefkorb.md"));
  const h = JSON.parse(brainCli(repo, "hinweise").stdout) as { datei: string }[];
  assert.equal(
    h.some((x) => x.datei.includes("/index-")),
    false,
  );
  assert.doesNotMatch(lies(repo, "content/pruefkorb.md"), /index-/);
});
