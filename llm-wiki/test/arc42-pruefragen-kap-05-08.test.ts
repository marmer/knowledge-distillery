// arc42-Prüffragen Kapitel 5–8 (#331): Form, Prüffragen und Darstellungsempfehlung je Kapitel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCliJson } from "./hilfen.ts";

type Eintrag = {
  kapitel: number;
  zweck: string;
  standardform: string;
  darstellung: string;
  pruefFragen: string[];
  abweichung: string;
};

function kapitel(nr: number, repo = neuesRepo()): Eintrag {
  const e = brainCliJson<Eintrag[]>(repo, "arc42-pruefragen", String(nr));
  assert.equal(e.length, 1);
  return e[0]!;
}

test("Kapitel 5–8 → Zweck, Standardform, mindestens drei Prüffragen und Darstellung gefüllt", () => {
  for (const nr of [5, 6, 7, 8]) {
    const e = kapitel(nr);
    assert.ok(e.zweck && e.standardform && e.darstellung, `Kapitel ${nr}: Felder`);
    assert.ok(e.pruefFragen.length >= 3, `Kapitel ${nr}: Prüffragen`);
    assert.equal(e.abweichung, "keine");
  }
});

test("Kapitel 5 → Ebene 1, Verantwortung je Baustein, eine Seite je Baustein, schlankes Diagramm mit Tabelle", () => {
  const e = kapitel(5);
  const text = JSON.stringify(e);
  assert.match(text, /Ebene 1/);
  assert.match(text, /Verantwortung/);
  assert.match(text, /eine Seite je Baustein/i);
  assert.match(e.darstellung, /flowchart/);
  assert.match(e.darstellung, /Tabelle/);
});

test("Kapitel 6 → eine Seite je Szenario, Sequenzdiagramm bei mehreren Beteiligten", () => {
  const e = kapitel(6);
  assert.match(JSON.stringify(e), /eine Seite je Szenario/i);
  assert.match(e.darstellung, /sequenceDiagram/);
  assert.match(e.darstellung, /Schrittliste/);
});

test("Kapitel 7 → eine Seite je Umgebung, C4Deployment oder flowchart, Zuordnung Baustein auf Knoten", () => {
  const e = kapitel(7);
  assert.match(JSON.stringify(e), /eine Seite je Umgebung/i);
  assert.match(e.darstellung, /C4Deployment/);
  assert.match(e.darstellung, /flowchart/);
  assert.match(JSON.stringify(e), /Baustein.*Knoten/);
});

test("Kapitel 8 → nur wichtige Konzepte, Verweise auf Bausteine, Datenmodell als erDiagram", () => {
  const e = kapitel(8);
  assert.match(e.pruefFragen.join(" "), /wichtig/);
  assert.match(e.standardform, /Konzept/);
  assert.match(e.darstellung, /erDiagram/);
});

test("Kapitel 5–8 → Ziel-Seite ergänzt und überschreibt Prüffragen", () => {
  const ziel = (rumpf: string) =>
    `---\ntype: ziel\ntitle: Ziel\ndescription: Ziel\nsources: []\ngenerated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\nx-brain-ziel-stand: 1\n---\n\n## Ziel\n\nText.\n\n${rumpf}\n`;
  const standard = kapitel(6);
  const repo = neuesRepo({
    "content/ziel.md": ziel(
      "## arc42-Prüffragen\n\n### Kapitel 6\n\n- Ist der Start des Systems beschrieben?\n\n### Kapitel 7 (überschreiben)\n\n- Nur diese?\n",
    ),
  });
  const k6 = kapitel(6, repo);
  assert.equal(k6.abweichung, "ergaenzt");
  assert.deepEqual(k6.pruefFragen, [...standard.pruefFragen, "Ist der Start des Systems beschrieben?"]);
  assert.deepEqual(kapitel(7, repo).pruefFragen, ["Nur diese?"]);
});
