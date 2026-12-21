import { test } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { lies, neuesRepo, schreibe, brainCli, registriereFassungen } from "./hilfen.ts";
import { quellenPfade } from "../src/pruefen/regeln/quellen-pfade.ts";
import { ladeSeite } from "../src/wiki/seiten.ts";

type Befund = { regel: string; datei: string; meldung: string };

/** Eine gültige Seite; `ohne` lässt Pflichtfelder weg, `koerper` ersetzt den Text. */
function seite({ ohne = [] as string[], koerper = "Text.\n", resource = "raw/fassungen/q/abc.md" } = {}): string {
  const felder: Record<string, string> = {
    type: "type: quelle",
    title: "title: Beispiel",
    description: "description: Eine Beispielseite",
    sources: `sources:\n  - id: q-1\n    resource: ${resource}\n    x-brain-stelle: Abschnitt 0`,
    generated: "generated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z",
  };
  const kopf = Object.entries(felder)
    .filter(([name]) => !ohne.includes(name))
    .map(([, zeile]) => zeile)
    .join("\n");
  return `---\n${kopf}\n---\n\n${koerper}`;
}

/** Repo mit einer gültigen Seite unter content/quellen/beispiel.md, bereits aufbereitet. */
function gueltigesWiki(): string {
  const repo = neuesRepo({
    "raw/fassungen/q/abc.md": "Quelle\n",
    "content/quellen/beispiel.md": seite({ koerper: "Siehe [Start](/index.md).\n" }),
  });
  registriereFassungen(repo);
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  return repo;
}

function befunde(repo: string, ...seiten: string[]): { code: number; befunde: Befund[] } {
  const r = brainCli(repo, "pruefen", ...seiten);
  return { code: r.code, befunde: JSON.parse(r.stdout) as Befund[] };
}

test("gültiges, aufbereitetes Wiki → keine Befunde, Exit-Code 0", () => {
  const repo = gueltigesWiki();

  const { code, befunde: liste } = befunde(repo);

  assert.deepEqual(liste, []);
  assert.equal(code, 0);
});

for (const feld of ["type", "title", "description", "sources", "generated"]) {
  test(`fehlendes Pflichtfeld ${feld} → genau ein Befund, Exit-Code ungleich 0`, () => {
    const repo = gueltigesWiki();
    schreibe(repo, { "content/quellen/beispiel.md": seite({ ohne: [feld] }) });
    brainCli(repo, "aufbereiten");

    const { code, befunde: liste } = befunde(repo);

    assert.equal(liste.length, 1, JSON.stringify(liste));
    assert.equal(liste[0].regel, "frontmatter");
    assert.equal(liste[0].datei, "content/quellen/beispiel.md");
    assert.match(liste[0].meldung, new RegExp(feld));
    assert.notEqual(code, 0);
  });
}

test("Seite ohne Frontmatter → Befund", () => {
  const repo = gueltigesWiki();
  schreibe(repo, { "content/notiz.md": "# Nur Text\n" });
  brainCli(repo, "aufbereiten");

  const { befunde: liste } = befunde(repo);

  assert.deepEqual(
    liste.map((b) => [b.regel, b.datei]),
    [["frontmatter", "content/notiz.md"]],
  );
});

test("defekter Verweis → genau ein Befund", () => {
  const repo = gueltigesWiki();
  schreibe(repo, {
    "content/quellen/beispiel.md": seite({
      koerper:
        "Gut: [a](/index.md), [b](beispiel.md), [c](https://example.org), [d](#anker).\nDefekt: [x](/fehlt/seite.md).\n",
    }),
  });

  const { befunde: liste } = befunde(repo);

  assert.equal(liste.length, 1, JSON.stringify(liste));
  assert.equal(liste[0].regel, "verweise");
  assert.equal(liste[0].datei, "content/quellen/beispiel.md");
  assert.match(liste[0].meldung, /\/fehlt\/seite\.md/);
});

test("fehlender sources-Pfad → genau ein Befund", () => {
  const repo = gueltigesWiki();
  schreibe(repo, { "content/quellen/beispiel.md": seite({ resource: "raw/fassungen/q/fehlt.md" }) });

  const { befunde: liste } = befunde(repo);

  assert.equal(liste.length, 1, JSON.stringify(liste));
  assert.equal(liste[0].regel, "quellen-pfade");
  assert.match(liste[0].meldung, /raw\/fassungen\/q\/fehlt\.md/);
});

test("quellen-pfade sollte eine registrierte Kopie-Fassung ohne Datei in raw/ als nicht auflösbar melden, mit Hinweis auf --materialisieren", () => {
  const repo = gueltigesWiki();
  rmSync(join(repo, "raw/fassungen/q/abc.md"));

  const { befunde: liste } = befunde(repo);

  assert.equal(liste.length, 1, JSON.stringify(liste));
  assert.equal(liste[0].regel, "quellen-pfade");
  assert.match(liste[0].meldung, /nicht auflösbar/);
  assert.match(liste[0].meldung, /--materialisieren/);
  assert.match(liste[0].meldung, /raw\/fassungen\/q\/abc\.md/);
});

test("quellen-pfade sollte eine URL als Quelle nicht als fehlende Datei melden", () => {
  const repo = gueltigesWiki();
  schreibe(repo, { "content/quellen/beispiel.md": seite({ resource: "https://example.org/quelle" }) });

  const { befunde: liste } = befunde(repo);

  assert.deepEqual(
    liste.filter((b) => b.regel === "quellen-pfade"),
    [],
  );
});

test("quellen-pfade sollte eine Quelle mit leerer resource melden, ohne abzubrechen", () => {
  const repo = gueltigesWiki();
  schreibe(repo, { "content/quellen/beispiel.md": seite({ resource: '" "' }) });

  const { befunde: liste } = befunde(repo);

  assert.deepEqual(
    liste.map((b) => [b.regel, b.meldung]),
    [["quellen-pfade", "sources[0] ohne resource"]],
  );
});

test("quellen-pfade sollte einen Quelleneintrag ohne Inhalt melden, ohne abzubrechen", () => {
  const repo = gueltigesWiki();
  schreibe(repo, {
    "content/quellen/beispiel.md":
      "---\ntype: quelle\ntitle: Beispiel\ndescription: Eine Beispielseite\nsources:\n  -\ngenerated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\nText.\n",
  });

  const { befunde: liste } = befunde(repo);

  assert.deepEqual(
    liste.map((b) => [b.regel, b.meldung]),
    [["quellen-pfade", "sources[0] ohne resource"]],
  );
});

test("quellen-pfade sollte einen lokalen Pfad mit Doppelpunkt ohne Datei melden, weil er kein Schema hat", () => {
  const repo = gueltigesWiki();
  schreibe(repo, { "content/quellen/beispiel.md": seite({ resource: "raw/fassungen/q/teil:2.md" }) });

  const { befunde: liste } = befunde(repo);

  assert.deepEqual(
    liste.map((b) => b.regel),
    ["quellen-pfade"],
  );
});

test("neue Seite ohne erneutes Aufbereiten → Befund veralteter Index", () => {
  const repo = gueltigesWiki();
  schreibe(repo, { "content/quellen/zweite.md": seite() });

  const { befunde: liste } = befunde(repo);

  assert.deepEqual(
    liste.map((b) => [b.regel, b.datei]),
    [["index-aktuell", "content/quellen/index.md"]],
  );
});

test("pruefen mit Seitenangabe → nur Befunde dieser Seiten", () => {
  const repo = gueltigesWiki();
  schreibe(repo, {
    "content/quellen/beispiel.md": seite({ ohne: ["title"] }),
    "content/quellen/zweite.md": seite({ ohne: ["description"] }),
  });
  brainCli(repo, "aufbereiten");

  const { befunde: liste } = befunde(repo, "content/quellen/zweite.md");

  assert.deepEqual(
    liste.map((b) => b.datei),
    ["content/quellen/zweite.md"],
  );
});

test("Ziel-Seite aus init (type ziel, ohne Belege) → im Root-Index, keine Befunde", () => {
  const repo = neuesRepo({
    "content/ziel.md": `---
type: ziel
title: Ziel und Perspektive
description: Wozu dieses Wiki Wissen sammelt
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
x-brain-skill: init/v0
---

## Ziel

Text.
`,
  });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  const { code, befunde: liste } = befunde(repo);

  assert.match(
    lies(repo, "content/index.md"),
    /^\* \[Ziel und Perspektive\]\(\/ziel\.md\) - Wozu dieses Wiki Wissen sammelt$/m,
  );
  assert.deepEqual(liste, []);
  assert.equal(code, 0);
});

test("Seiten mit neuem Skill-Namen (brain-ziel, brain-retro) bestehen pruefen wie die mit altem (#371)", () => {
  const repo = neuesRepo({
    "content/ziel.md": `---
type: ziel
title: Ziel und Perspektive
description: Wozu dieses Wiki Wissen sammelt
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
x-brain-skill: brain-ziel/v2
---

## Ziel

Text.
`,
  });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  const { code, befunde: liste } = befunde(repo);

  assert.deepEqual(liste, []);
  assert.equal(code, 0);
});

test("Antwortseite aus query (type antwort, Belege und Verweise) → im Bereichsindex, keine Befunde", () => {
  const repo = neuesRepo({
    "raw/fassungen/q/abc.md": "Quelle\n",
    "content/komponenten/system.md": seite({ koerper: "System.\n" }),
    "content/antworten/welche-systeme.md": `---
type: antwort
title: Welche Systeme gibt es?
description: Antwort auf die Frage nach den Systemen
sources:
  - id: q-1
    resource: raw/fassungen/q/abc.md
    x-brain-stelle: Abschnitt 0
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
x-brain-skill: query/v0
x-brain-frage: Welche Systeme gibt es?
---

Es gibt ein [System](/komponenten/system.md).[^q-1]

[^q-1]: Quelle, Abschnitt 0
`,
  });
  registriereFassungen(repo);
  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  const { code, befunde: liste } = befunde(repo);

  assert.match(lies(repo, "content/index.md"), /^\* \[Antworten\]\(\/antworten\/index\.md\)/m);
  assert.match(
    lies(repo, "content/antworten/index.md"),
    /^\* \[Welche Systeme gibt es\?\]\(\/antworten\/welche-systeme\.md\) - Antwort auf die Frage nach den Systemen$/m,
  );
  assert.deepEqual(liste, []);
  assert.equal(code, 0);
});

test("Retro-Seite (type retro, ohne Belege, Messwerte mit null) → im Bereich Retro, keine Befunde", () => {
  const repo = neuesRepo({
    "raw/fassungen/q/abc.md": "Quelle\n",
    "content/komponenten/system.md": seite({ koerper: "System.\n" }),
    "content/retro/2026-01-01-q.md": `---
type: retro
title: Retro 2026-01-01 q
description: Rückschau auf den Ingest der Quelle q
sources: []
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
x-brain-skill: wiki-retro/v0
x-brain-retro-zu: [q]
x-brain-messwerte:
  dauer_min: 12
  tokens: null
---

Ein Ingest, eine Quelle, ohne Befunde.

## Messwerte

| Messwert | Wert | Herkunft |
|---|---|---|
| Tokens | nicht gemeldet | – |

## Auffälligkeiten

- Laufzeit: [System](/komponenten/system.md) brauchte die meiste Zeit.

## Umgesetzt

Nichts.

## Offene Vorschläge

Keine offenen Vorschläge.
`,
  });
  registriereFassungen(repo);
  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  const { code, befunde: liste } = befunde(repo);

  assert.match(lies(repo, "content/index.md"), /^\* \[Retro\]\(\/retro\/index\.md\)/m);
  assert.match(lies(repo, "content/retro/index.md"), /^\* \[Retro 2026-01-01 q\]\(\/retro\/2026-01-01-q\.md\) - /m);
  assert.deepEqual(liste, []);
  assert.equal(code, 0);
});

test("verweise sollte Fragment und Abfrage abschneiden, auch bei mehreren # und ?", () => {
  const repo = gueltigesWiki();
  schreibe(repo, {
    "content/quellen/beispiel.md": seite({
      koerper: "Gut: [a](/index.md#abschnitt?x=1#y), [b](/index.md?#).\nDefekt: [x](/fehlt.md#a?b).\n",
    }),
  });

  const { befunde: liste } = befunde(repo);

  assert.equal(liste.length, 1, JSON.stringify(liste));
  assert.equal(liste[0].regel, "verweise");
  assert.match(liste[0].meldung, /\/fehlt\.md/);
});

test("quellen-pfade: Pflegeseite index.md mit Quelle ohne resource bleibt ohne Befund", () => {
  const wurzel = neuesRepo({
    "content/index.md": `---
type: index
title: Index
description: Index
sources:
  - titel: ohne Pfad
---

Text.
`,
  });
  assert.deepEqual(quellenPfade.pruefe({ wurzel, seiten: [ladeSeite(wurzel, "content/index.md")] }), []);
});
