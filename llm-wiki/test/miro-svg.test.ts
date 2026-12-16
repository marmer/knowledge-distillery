// Miro-SVG-Exporte (Miro MCP, canvas_read_as_svg): .md-Fassungen, die aus einem
// HTML-Kommentar und einem <svg> mit data-miro-id bestehen; die Inhalte stecken in
// data-content-Attributen (HTML-maskiert) und <textArea>-Elementen. Der Markdown-Adapter
// wandelt sie in Klartext um, damit die Belegprüfung (woertlich) Zahlen und Zitate
// in der Stelle findet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lies, neuesRepo, brainCli, brainCliJson } from "./hilfen.ts";

const MIRO = `<!-- Maschinen-Export aus Miro (canvas_read_as_svg, Miro MCP).
Board: https://miro.com/app/board/uXjVJmPrLmA=/
Frame: „Ergebnis Top 5 Chalanger (Top Qualitätsziele)“ (data-miro-id 111)
Export: 2026-12-09T22:10:19Z, unverändert, nichts ergänzt oder geschärft. -->
<svg viewBox="0 0 3840 2160" xmlns="http://www.w3.org/2000/svg">
<g id="m111" data-miro-id="111" data-frame="Ergebnis Top 5 Chalanger (Top Qualitätsziele)">
<rect data-type="frame" x="0" y="0" width="100" height="100" fill="#ffffff" data-title="Ergebnis Top 5 Chalanger (Top Qualitätsziele)" />
<rect id="a" data-miro-id="a" data-type="sticky" x="1" y="1" width="10" height="10" data-content="&lt;p&gt;Verkaufen durch Optik &amp;amp; Verwendung ist sichtbar&lt;/p&gt;" data-color="light_yellow" />
<rect id="b" data-miro-id="b" data-type="sticky" x="2" y="2" width="10" height="10" data-content="&lt;p&gt;75&lt;/p&gt;" data-color="light_yellow" />
<rect id="c" data-miro-id="c" data-type="sticky" x="3" y="3" width="10" height="10" data-content="&lt;p&gt;&lt;strong&gt;✓&lt;/strong&gt;&lt;/p&gt;&lt;p&gt;nach bisherigem Kenntnisstand gut vertreten&lt;/p&gt;" data-color="light_green" />
<textArea id="d" data-miro-id="d" x="4" y="4" width="50" height="20" fill="#1a1a1a">&lt;p&gt;Übernahme, Prüfung und Verarbeitung von Beitragsdaten.&lt;/p&gt;</textArea>
<image id="e" data-miro-id="e" data-type="image" href="https://api.miro.example/v2/bilder/1" x="5" y="5" width="0" height="0" />
</g>
</svg>
`;

function fassungVon(repo: string): string {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  return e.fassung;
}

test("auszug einer Miro-SVG-Fassung → data-content- und textArea-Texte als Klartext, eine Stelle", () => {
  const repo = neuesRepo({ "raw/wand.md": MIRO });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.match(text, /adapter=markdown v2/);
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Abschnitt 0]"]);
  // Frame-Titel, Sticky-Texte (mit & statt &amp;), Legenden-Sticky, textArea-Text
  assert.ok(text.includes("[Frame] Ergebnis Top 5 Chalanger (Top Qualitätsziele)"), text);
  assert.ok(text.includes("[Sticky] Verkaufen durch Optik & Verwendung ist sichtbar"), text);
  assert.ok(text.includes("[Sticky] 75"), text);
  assert.ok(text.includes("[Sticky] ✓ nach bisherigem Kenntnisstand gut vertreten"), text);
  assert.ok(text.includes("[Textfeld] Übernahme, Prüfung und Verarbeitung von Beitragsdaten."), text);
  assert.ok(text.includes("[Bild]"), text);
  // Der SVG-Quelltext selbst steht nicht mehr im Auszug
  assert.ok(!text.includes("<svg"), text);
  // DerHTML-Kommentar (Herkunft) bleibt erhalten
  assert.ok(text.includes("Maschinen-Export aus Miro"), text);
});

test("pruefen: woertlich findet Zahlen und Zitate in Miro-SVG-Fassungen", () => {
  const repo = neuesRepo({
    "raw/fassungen/wand/abc123456789.md": MIRO,
    "content/quellen/wand.md": `---
type: quelle
title: Wand
description: Eine Moderationswand
sources:
  - id: wand-0
    resource: raw/fassungen/wand/abc123456789.md
    x-brain-stelle: Abschnitt 0
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

Die Wand nennt „Verkaufen durch Optik & Verwendung ist sichtbar“ und den Wert 75.[^wand-0]

[^wand-0]: Wand, Abschnitt 0
`,
  });
  brainCli(repo, "fassungen");
  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  const r = brainCli(repo, "pruefen", "content/quellen/wand.md");

  const befunde = JSON.parse(r.stdout) as { regel: string; meldung: string }[];
  assert.deepEqual(
    befunde.filter((b) => b.regel === "woertlich"),
    [],
    JSON.stringify(befunde),
  );
});

test("Markdown mit gewöhnlichem <svg> ohne data-miro-id bleibt unverändert", () => {
  const quelle = `# Titel

<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1" /></svg>

Absatz mit 42.
`;
  const repo = neuesRepo({ "raw/notiz.md": quelle });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.match(text, /adapter=markdown v2/);
  assert.ok(text.includes("<svg"), text);
  assert.ok(text.includes("Absatz mit 42."), text);
});

test("Miro-SVG: ein `<` im Text schluckt bis zum nächsten `>`, Tags fallen weg (Grenzfälle für die Tag-Entfernung)", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><g>
<textArea id="d" data-miro-id="d" x="4" y="4" width="50" height="20">&lt;p&gt;a &lt; b &lt; c &gt; d&lt;/p&gt;</textArea>
<textArea id="e" data-miro-id="e" x="5" y="5" width="50" height="20">&lt;p&gt;x &lt; y&lt;/p&gt;</textArea>
</g></svg>
`;
  const repo = neuesRepo({ "raw/wand.md": svg });
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  const r = brainCli(repo, "auszug", e.fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  // „a < b < c > d“: der Bereich von dem ersten < bis zum > fällt weg, danach bleibt „d“.
  assert.ok(text.includes("[Textfeld] a d\n"), text);
  // „x < y</p>“: das < reicht bis zum > von </p>, es bleibt „x“.
  assert.ok(text.includes("[Textfeld] x\n"), text);
});
