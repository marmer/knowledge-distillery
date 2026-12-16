// Stellen bei Excel-Quellen: Blattname, bei großen Blättern Zeilenbereiche (Schema, „Excel“).
// Nahtstelle bleibt ./brain mit synthetischen Excel-Dateien.
import { test } from "node:test";
import assert from "node:assert/strict";
import { type Blatt, xlsx } from "./xlsx.ts";
import { lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Befund = { regel: string; datei: string; meldung: string };
type Eintrag = { quelle: string; fassung: string };

const ziel = (grenze?: unknown) =>
  `---\ntype: ziel\ntitle: Ziel\ndescription: Ziel\nsources: []\n${
    grenze === undefined ? "" : `x-brain-excel-zeilen: ${JSON.stringify(grenze)}\n`
  }generated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\n## Ziel\n\nTest.\n`;

/** Blatt mit Kopfzeile und `n - 1` Datenzeilen (Zeile i: Posten i, Betrag i*10). */
function blatt(name: string, n: number): Blatt {
  const zeilen: Blatt["zeilen"] = [["Posten", "Betrag"]];
  for (let i = 2; i <= n; i++) zeilen.push([`Posten ${i}`, i * 10]);
  return { name, zeilen };
}

function stellen(repo: string, fassung: string): string[] {
  const r = brainCli(repo, "auszug", fassung);
  assert.equal(r.code, 0, r.stderr);
  return lies(repo, r.stdout.trim()).match(/^\[Stelle: .*\]$/gm) ?? [];
}

function fassungVon(repo: string): string {
  return brainCliJson<Eintrag[]>(repo, "fassungen")[0].fassung;
}

test("kleines Blatt → eine Stelle `Blatt <Name>`", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("Kataster", 5), blatt("Leer", 1)]) });

  assert.deepEqual(stellen(repo, fassungVon(repo)), ["[Stelle: Blatt Kataster]", "[Stelle: Blatt Leer]"]);
});

test("großes Blatt → Zeilenbereiche nach der Grenze auf der Ziel-Seite, Kopfzeile je Bereich wiederholt", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("Kataster", 7)]), "content/ziel.md": ziel(3) });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), [
    "[Stelle: Blatt Kataster, Zeilen 1–3]",
    "[Stelle: Blatt Kataster, Zeilen 4–6]",
    "[Stelle: Blatt Kataster, Zeilen 7–7]",
  ]);
  const zweite = text.slice(text.indexOf("Zeilen 4–6"), text.indexOf("Zeilen 7–7"));
  assert.match(zweite, /^\| Posten +\| Betrag +\|$/m);
  assert.match(zweite, /^\| Posten 4 +\| 40 +\|$/m);
  assert.doesNotMatch(zweite, /Posten 3/);
});

test("Zeilenbereiche nennen die Zeilennummern des Blatts, auch wenn leere Zeilen dazwischen liegen", () => {
  const zeilen: Blatt["zeilen"] = [["Posten"], ["a"], [null], [null], ["b"], ["c"]];
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([{ name: "L", zeilen }]), "content/ziel.md": ziel(3) });

  assert.deepEqual(stellen(repo, fassungVon(repo)), ["[Stelle: Blatt L, Zeilen 1–5]", "[Stelle: Blatt L, Zeilen 6–6]"]);
});

test("ohne Angabe gilt der Standard 50: 50 Zeilen eine Stelle, 51 Zeilen zwei", () => {
  const a = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("A", 50)]) });
  const b = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("A", 51)]) });

  assert.deepEqual(stellen(a, fassungVon(a)), ["[Stelle: Blatt A]"]);
  assert.deepEqual(stellen(b, fassungVon(b)), ["[Stelle: Blatt A, Zeilen 1–50]", "[Stelle: Blatt A, Zeilen 51–51]"]);
});

test("Grenze nachträglich geändert → der Auszug wird neu erzeugt", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("A", 6)]) });
  const fassung = fassungVon(repo);
  assert.deepEqual(stellen(repo, fassung), ["[Stelle: Blatt A]"]);

  schreibe(repo, { "content/ziel.md": ziel(2) });

  assert.equal(stellen(repo, fassung).length, 3);
});

test("ungültige Grenze → Befund excel-zeilen, es gilt der Standard", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("A", 6)]), "content/ziel.md": ziel("viel") });
  const fassung = fassungVon(repo);

  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  const befunde = (JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[]).filter((b) => b.regel === "excel-zeilen");
  assert.equal(befunde.length, 1);
  assert.match(befunde[0].meldung, /x-brain-excel-zeilen/);
  assert.deepEqual(stellen(repo, fassung), ["[Stelle: Blatt A]"]);
});

function seite(fassung: string, belege: [string, string][], koerper: string): string {
  const sources = belege
    .map(([id, stelle]) => `  - id: ${id}\n    resource: ${fassung}\n    x-brain-stelle: ${stelle}`)
    .join("\n");
  return `---\ntype: quelle\ntitle: Plan\ndescription: D\nsources:\n${sources}\ngenerated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\n${koerper}`;
}

function pruefe(repo: string): Befund[] {
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  return (JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[]).filter((b) => b.regel !== "excel-zeilen");
}

test("woertlich sucht nur im belegten Zeilenbereich", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("Kataster", 7)]), "content/ziel.md": ziel(3) });
  const fassung = fassungVon(repo);
  const beleg = (stelle: string, text: string) =>
    seite(fassung, [["p", stelle]], `${text}[^p]\n\n[^p]: Plan, ${stelle}\n`);

  schreibe(repo, { "content/quellen/plan.md": beleg("Blatt Kataster, Zeilen 4–6", "Der Betrag 50 steht dort.") });
  assert.deepEqual(pruefe(repo), []);

  schreibe(repo, { "content/quellen/plan.md": beleg("Blatt Kataster, Zeilen 4–6", "Der Betrag 20 steht dort.") });
  assert.deepEqual(
    pruefe(repo).map((b) => b.regel),
    ["woertlich"],
  );

  schreibe(repo, { "content/quellen/plan.md": beleg("Blatt Kataster, Zeilen 1–3", "Der Betrag 20 steht dort.") });
  assert.deepEqual(pruefe(repo), []);
});

test("alte Stellenform (`Blatt 2`, `Blatt 1 – Name`) bleibt für ältere Fassungen gültig", () => {
  const repo = neuesRepo({
    "raw/plan.xlsx": xlsx([blatt("Systeme", 3), blatt("Kataster", 7)]),
    "content/ziel.md": ziel(3),
  });
  const fassung = fassungVon(repo);
  const koerper = "Betrag 20.[^a] Betrag 60.[^b]\n\n[^a]: Plan\n[^b]: Plan\n";
  schreibe(repo, {
    "content/quellen/plan.md": seite(
      fassung,
      [
        ["a", "Blatt 1 – Systeme"],
        ["b", "Blatt 2"],
      ],
      koerper,
    ),
  });

  assert.deepEqual(pruefe(repo), []);
});

test("neue Fassung mit eingefügtem und umsortiertem Blatt → Belege bleiben unverändert, nichts verschoben", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("Systeme", 3), blatt("Kataster", 4)]) });
  const alt = fassungVon(repo);
  schreibe(repo, { "raw/plan.xlsx": xlsx([blatt("Neu", 2), blatt("Kataster", 4), blatt("Systeme", 3)]) });
  brainCliJson(repo, "fassungen");
  schreibe(repo, {
    "content/quellen/plan.md": seite(
      alt,
      [
        ["a", "Blatt Systeme"],
        ["b", "Blatt Kataster"],
      ],
      "Text.\n",
    ),
  });

  const e = brainCliJson<{
    unveraendert: number;
    stellen: { stelle: string; status: string }[];
    seiten: { betroffen: boolean; belege: { status: string; neueStelle?: string }[] }[];
  }>(repo, "vergleich", "plan");

  assert.deepEqual(
    e.stellen.map((s) => [s.stelle, s.status]),
    [["Blatt Neu", "hinzugefügt"]],
  );
  assert.equal(e.unveraendert, 2);
  assert.equal(e.seiten[0].betroffen, false);
  assert.deepEqual(
    e.seiten[0].belege.map((b) => [b.status, b.neueStelle]),
    [
      ["unverändert", undefined],
      ["unverändert", undefined],
    ],
  );
});

test("vergleich meldet Änderungen je Zeilenbereich", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("K", 7)]), "content/ziel.md": ziel(3) });
  brainCliJson(repo, "fassungen");
  const neu = blatt("K", 7);
  neu.zeilen[4] = ["Posten 5", 99];
  schreibe(repo, { "raw/plan.xlsx": xlsx([neu]) });
  brainCliJson(repo, "fassungen");

  const e = brainCliJson<{ unveraendert: number; stellen: { stelle: string; status: string }[] }>(
    repo,
    "vergleich",
    "plan",
  );

  assert.deepEqual(
    e.stellen.map((s) => [s.stelle, s.status]),
    [["Blatt K, Zeilen 4–6", "geändert"]],
  );
  assert.equal(e.unveraendert, 2);
});

test("vergleich: Beleg `Blatt <Name>` und `Blatt <n>` auf ein großes Blatt bemerkt Änderungen in späteren Bereichen", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("Kataster", 9)]), "content/ziel.md": ziel(3) });
  const alt = fassungVon(repo);
  const geaendert = blatt("Kataster", 9);
  geaendert.zeilen[7] = ["Posten 8", 999];
  schreibe(repo, { "raw/plan.xlsx": xlsx([geaendert]) });
  brainCliJson(repo, "fassungen");
  schreibe(repo, {
    "content/quellen/plan.md": seite(
      alt,
      [
        ["a", "Blatt Kataster"],
        ["b", "Blatt 1"],
        ["c", "Blatt Kataster, Zeilen 1–3"],
      ],
      "Text.\n",
    ),
  });

  const e = brainCliJson<{ seiten: { betroffen: boolean; belege: { id: string; status: string }[] }[] }>(
    repo,
    "vergleich",
    "plan",
  );

  assert.equal(e.seiten[0].betroffen, true);
  assert.deepEqual(
    e.seiten[0].belege.map((b) => [b.id, b.status]),
    [
      ["a", "geändert"],
      ["b", "geändert"],
      ["c", "unverändert"],
    ],
  );
});

test("vergleich sollte bei einem Beleg auf ein großes Blatt, das es nicht mehr gibt, entfernt melden und die Seite als betroffen kennzeichnen", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("Systeme", 3), blatt("Kataster", 60)]) });
  const alt = fassungVon(repo);
  schreibe(repo, { "raw/plan.xlsx": xlsx([blatt("Systeme", 3)]) });
  brainCliJson(repo, "fassungen");
  schreibe(repo, { "content/quellen/plan.md": seite(alt, [["k", "Blatt Kataster"]], "Text.\n") });

  const e = brainCliJson<{ seiten: { betroffen: boolean; belege: { id: string; status: string }[] }[] }>(
    repo,
    "vergleich",
    "plan",
  );

  assert.equal(e.seiten[0].betroffen, true);
  assert.deepEqual(
    e.seiten[0].belege.map((b) => [b.id, b.status]),
    [["k", "entfernt"]],
  );
});

test("vergleich sollte bei einem Beleg `Blatt <n>` (alte Form) auf ein großes Blatt, das nur umgestellt wurde, verschoben mit neuer Stelle melden", () => {
  const repo = neuesRepo({ "raw/plan.xlsx": xlsx([blatt("Systeme", 3), blatt("Kataster", 60)]) });
  const alt = fassungVon(repo);
  schreibe(repo, { "raw/plan.xlsx": xlsx([blatt("Kataster", 60), blatt("Systeme", 3)]) });
  brainCliJson(repo, "fassungen");
  schreibe(repo, { "content/quellen/plan.md": seite(alt, [["b", "Blatt 2"]], "Text.\n") });

  const e = brainCliJson<{
    seiten: { betroffen: boolean; belege: { id: string; status: string; neueStelle?: string }[] }[];
  }>(repo, "vergleich", "plan");

  assert.equal(e.seiten[0].betroffen, false);
  assert.deepEqual(
    e.seiten[0].belege.map((b) => [b.id, b.status, b.neueStelle]),
    [["b", "verschoben", "Blatt Kataster"]],
  );
});
