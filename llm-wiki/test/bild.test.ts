// Bild-Adapter (Workshop-Fotos): Der Auszug verweist auf das Bild und enthält die Transkription des Agenten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync, crc32 } from "node:zlib";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

/** Synthetisches, gültiges PNG (1×1 Pixel, weiß). */
function png(): Buffer {
  const block = (typ: string, daten: Buffer) => {
    const kopf = Buffer.alloc(4);
    kopf.writeUInt32BE(daten.length);
    const rumpf = Buffer.concat([Buffer.from(typ, "ascii"), daten]);
    const pruef = Buffer.alloc(4);
    pruef.writeUInt32BE(crc32(rumpf));
    return Buffer.concat([kopf, rumpf, pruef]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr.writeUInt8(8, 8); // Bittiefe
  ihdr.writeUInt8(2, 9); // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    block("IHDR", ihdr),
    block("IDAT", deflateSync(Buffer.from([0, 255, 255, 255]))),
    block("IEND", Buffer.alloc(0)),
  ]);
}

function fassungVon(repo: string): string {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  return e.fassung;
}

test("auszug eines Fotos ohne Transkription → Bildverweis, Stelle „Bild 1“ und Platz für die Transkription", () => {
  const repo = neuesRepo({ "raw/flipchart.png": png() });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Bild 1]"]);
  assert.ok(text.includes(fassung), "Auszug nennt die Bilddatei");
  assert.ok(text.includes(fassung.replace(/\.png$/, ".transkription.md")), "Auszug nennt den Ort der Transkription");
  assert.match(text, /Noch keine Transkription/);
  assert.match(text, /adapter=bild/);
});

function seite(fassung: string, aussage: string): string {
  return `---
type: quelle
title: Flipchart
description: Foto eines Flipcharts
sources:
  - id: flip
    resource: ${fassung}
    x-brain-stelle: Bild 1
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

${aussage}[^flip]

[^flip]: Flipchart, Bild 1
`;
}

test("transkription ablegen → Auszug enthält sie unter „Bild 1“, pruefen prüft Belege auf das Bild wörtlich", () => {
  const repo = neuesRepo({ "raw/flipchart.png": png(), "notiz.md": "## Ziele\n\n- 3 Systeme ablösen bis 2027\n" });
  const fassung = fassungVon(repo);

  const t = brainCli(repo, "transkription", fassung, "notiz.md");

  assert.equal(t.code, 0, t.stderr);
  const ablage = fassung.replace(/\.png$/, ".transkription.md");
  assert.equal(lies(repo, ablage), "## Ziele\n\n- 3 Systeme ablösen bis 2027\n");
  const text = lies(repo, brainCli(repo, "auszug", fassung).stdout.trim());
  assert.ok(text.indexOf("[Stelle: Bild 1]") < text.indexOf("3 Systeme ablösen bis 2027"));
  assert.doesNotMatch(text, /Noch keine Transkription/);

  schreibe(repo, { "content/quellen/flipchart.md": seite(fassung, "Bis 2027 sollen 3 Systeme abgelöst werden.") });
  const gut = JSON.parse(brainCli(repo, "pruefen", "content/quellen/flipchart.md").stdout);
  assert.deepEqual(gut, []);

  schreibe(repo, { "content/quellen/flipchart.md": seite(fassung, "Bis 2027 sollen 4 Systeme abgelöst werden.") });
  const schlecht = JSON.parse(brainCli(repo, "pruefen", "content/quellen/flipchart.md").stdout) as { regel: string }[];
  assert.deepEqual(
    schlecht.map((b) => b.regel),
    ["woertlich"],
  );
});

test("Transkription mit Stellenmarken → Ablehnung mit Lösungshinweis (das Bild ist selbst eine Stelle), nichts abgelegt", () => {
  const repo = neuesRepo({ "raw/flipchart.png": png(), "notiz.md": "[Stelle: Bild 1]\n\n- Wichtigkeit 1–3\n" });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "transkription", fassung, "notiz.md");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Das Bild ist selbst eine Stelle/);
  assert.match(r.stderr, /streichen/);
  assert.equal(existsSync(join(repo, fassung.replace(/\.png$/, ".transkription.md"))), false);
});

test("auszug eines HEIC-Fotos → klarer Befund (Exit 3) mit Hinweis, es als JPG zu speichern", () => {
  const repo = neuesRepo({ "raw/wand.heic": "\x00\x00\x00\x18ftypheic" });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 3);
  assert.match(r.stderr, /HEIC/);
  assert.match(r.stderr, /\.jpg/);
});

test("auszug eines Fotos im JFIF-Format (.jfif) → wie bei .png eine Stelle „Bild 1“", () => {
  const repo = neuesRepo({ "raw/wand.jfif": png() });
  const fassung = fassungVon(repo);

  const r = brainCli(repo, "auszug", fassung);

  assert.equal(r.code, 0, r.stderr);
  const text = lies(repo, r.stdout.trim());
  assert.deepEqual(text.match(/^\[Stelle: .*\]$/gm), ["[Stelle: Bild 1]"]);
  assert.ok(text.includes(fassung), "Auszug nennt die Bilddatei");
  assert.match(text, /adapter=bild/);
});
