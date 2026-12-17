// Regel zeitstempel-zukunft: generated.at und verified[].at dürfen nicht nach dem Prüfzeitpunkt liegen
// (geschätzte Zeiten fallen so auf). Eine Toleranz von fünf Minuten fängt Uhrabweichungen ab.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, brainCli } from "./hilfen.ts";
import { zeitstempelZukunft } from "../src/pruefen/regeln/zeitstempel-zukunft.ts";
import { ladeSeite } from "../src/wiki/seiten.ts";

type Befund = { regel: string; datei: string; meldung: string };

function befunde(generated: string, verified = ""): Befund[] {
  const repo = neuesRepo({
    "content/begriff.md": `---
type: fachbegriff
title: Begriff
description: Ein Begriff
sources: []
generated:
  by: test/0
  at: ${generated}
${verified}---

Text.
`,
  });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  return (JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[]).filter((b) => b.regel === "zeitstempel-zukunft");
}

const inStunden = (h: number) => new Date(Date.now() + h * 3600_000).toISOString().replace(/\.\d+Z$/, "Z");

test("generated.at in der Zukunft → ein Befund zeitstempel-zukunft", () => {
  const liste = befunde(inStunden(2));

  assert.deepEqual(
    liste.map((b) => b.datei),
    ["content/begriff.md"],
  );
  assert.match(liste[0].meldung, /generated\.at/);
});

test("verified.at in der Zukunft → ein Befund; Zeiten in der Vergangenheit → keiner", () => {
  assert.equal(befunde("2026-01-01T00:00:00Z", `verified:\n  - by: human:mm\n    at: ${inStunden(3)}\n`).length, 1);
  assert.deepEqual(befunde("2026-01-01T00:00:00Z", "verified:\n  - by: human:mm\n    at: 2026-01-02T00:00:00Z\n"), []);
  assert.deepEqual(befunde(inStunden(-1)), []);
});

const inMinuten = (m: number) => new Date(Date.now() + m * 60_000).toISOString().replace(/\.\d+Z$/, "Z");

test("zeitstempel-zukunft sollte einen Zeitpunkt bis fünf Minuten voraus nicht melden, einen weiter voraus schon", () => {
  const knapp = befunde(inMinuten(2));
  const weit = befunde(inMinuten(10));

  assert.deepEqual(knapp, []);
  assert.equal(weit.length, 1);
});

test("zeitstempel-zukunft sollte eine Seite ohne Frontmatter nicht melden, ohne abzubrechen", () => {
  const repo = neuesRepo({ "content/notiz.md": "# Nur Text\n" });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);

  const liste = JSON.parse(brainCli(repo, "pruefen").stdout) as Befund[];

  assert.deepEqual(
    liste.filter((b) => b.regel === "zeitstempel-zukunft"),
    [],
  );
});

test("zeitstempel-zukunft sollte einen leeren Eintrag in verified übergehen, statt abzubrechen", () => {
  assert.deepEqual(befunde("2026-01-01T00:00:00Z", "verified:\n  -\n"), []);
});

test("zeitstempel-zukunft: genau fünf Minuten voraus ist noch tolerant, bei generated.at und bei verified.at", () => {
  const jetzt = Date.parse("2026-03-01T10:00:00Z");
  const repo = neuesRepo({
    "content/begriff.md": `---
type: fachbegriff
title: Begriff
description: Ein Begriff
sources: []
generated:
  by: test/0
  at: 2026-03-01T10:05:00Z
verified:
  - by: human:mv
    at: 2026-03-01T10:05:00Z
---

Text.
`,
  });
  mock.method(Date, "now", () => jetzt);
  try {
    assert.deepEqual(zeitstempelZukunft.pruefe({ wurzel: repo, seiten: [ladeSeite(repo, "content/begriff.md")] }), []);
  } finally {
    mock.restoreAll();
  }
});
