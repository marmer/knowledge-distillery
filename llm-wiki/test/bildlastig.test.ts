// Ermittlung bildlastiger Stellen ohne Transkription (src/auszug/bildlastig.ts) über ihre Schnittstelle:
// eine Fassung in einem temporären Wiki, ohne ./brain-Aufruf, damit die Zweige im selben Prozess laufen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bildlastigOffen } from "../src/auszug/bildlastig.ts";
import { pptx } from "./pptx.ts";
import { schreibe } from "./hilfen.ts";

const LANG = "Ein längerer Absatz mit genug Text, damit die Folie nicht als bildlastig gilt, weil sie selbst erzählt.";
const DATEI = "raw/fassungen/vortrag/abc123.pptx";
const ABLAGE = "raw/fassungen/vortrag/abc123.transkription.md";

const fassung = (datei: string) => ({ pruefsumme: "0".repeat(64), datei, erkannt: "2026-01-01T00:00:00Z" });

function wurzelMit(dateien: Record<string, Buffer | string>): string {
  const wurzel = mkdtempSync(join(tmpdir(), "brain-test-bildlastig-"));
  schreibe(wurzel, dateien);
  return wurzel;
}

const vortrag = () =>
  pptx([
    { titel: "Ist", texte: [LANG] },
    { titel: "Architektur", bild: true },
  ]);

test("bildlastig sollte eine Folie mit Bild und ohne Text als offen melden", async () => {
  const wurzel = wurzelMit({ [DATEI]: vortrag() });

  const hinweis = await bildlastigOffen(wurzel, fassung(DATEI));

  assert.equal(hinweis?.art, "Folie");
  assert.deepEqual(hinweis?.nummern, [2]);
  assert.match(hinweis?.meldung ?? "", /Folie 2/);
});

test("bildlastig sollte eine Folie mit vorhandener Transkription nicht mehr als offen melden", async () => {
  const wurzel = wurzelMit({
    [DATEI]: vortrag(),
    [ABLAGE]: "[Stelle: Folie 2]\n\nArchitektur: drei Schichten\n",
  });

  const hinweis = await bildlastigOffen(wurzel, fassung(DATEI));

  assert.equal(hinweis, null);
});

test("bildlastig sollte bei einer ungültigen Transkriptionsablage jede bildlastige Folie als offen melden", async () => {
  const wurzel = wurzelMit({ [DATEI]: vortrag(), [ABLAGE]: "Text ohne Marke\n" });

  const hinweis = await bildlastigOffen(wurzel, fassung(DATEI));

  assert.deepEqual(hinweis?.nummern, [2]);
});

test("bildlastig sollte bei einer nicht lesbaren Fassung keinen Hinweis liefern; den Befund meldet auszug", async () => {
  const wurzel = wurzelMit({ [DATEI]: "kein PowerPoint-Paket" });

  const hinweis = await bildlastigOffen(wurzel, fassung(DATEI));

  assert.equal(hinweis, null);
});

test("bildlastig sollte bei einer fehlenden Fassungsdatei keinen Hinweis liefern", async () => {
  const wurzel = wurzelMit({});

  const hinweis = await bildlastigOffen(wurzel, fassung(DATEI));

  assert.equal(hinweis, null);
});

test("bildlastig sollte bei einem Dateityp ohne Bildlast-Erkennung keinen Hinweis liefern", async () => {
  const wurzel = wurzelMit({ "raw/fassungen/notiz/abc.md": "# Notiz\n\nText\n" });

  const hinweis = await bildlastigOffen(wurzel, fassung("raw/fassungen/notiz/abc.md"));

  assert.equal(hinweis, null);
});
