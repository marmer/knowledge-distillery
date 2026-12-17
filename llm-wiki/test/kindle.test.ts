// Adapter für MOBI und AZW3: Umwandlung nach EPUB im Werkzeug-Image, Auszug über den EPUB-Adapter.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { epub } from "./epub.ts";
import { umwandlungsFehler } from "../src/auszug/adapter/kindle-fehler.ts";
import { brainCli, brainCliJson, gibtEs, lies, neuesRepo } from "./hilfen.ts";

const daten = (name: string): Buffer => readFileSync(new URL(`./daten/${name}`, import.meta.url));

const TEXT =
  "Das ist ein deutscher Text, der nicht leer ist und mit dem die Sprache erkannt wird, weil er von der Praxis und den Grundlagen des Betriebs handelt. ";

/** Quelle der Fixtures (daten/README.md): `beispiel.mobi` und `beispiel.azw3` sind daraus umgewandelt. */
const BEISPIEL_EPUB = epub({
  metadaten: { titel: "Beispielbuch", autor: ["Erika Muster"], sprache: "de" },
  kapitel: [
    {
      datei: "a.xhtml",
      html: `<h1 id="a">Einstieg</h1><p>Text A. ${TEXT}</p><h2 id="x">Grundlagen</h2><p>Text A1.</p><h2 id="y">Praxis</h2><p>Text A2.</p>`,
    },
    { datei: "b.xhtml", html: '<h1 id="b">Ausblick</h1><p>Text B.</p>' },
  ],
  verzeichnis: [
    {
      titel: "Einstieg",
      href: "a.xhtml#a",
      unter: [
        { titel: "Grundlagen", href: "a.xhtml#x" },
        { titel: "Praxis", href: "a.xhtml#y" },
      ],
    },
    { titel: "Ausblick", href: "b.xhtml#b" },
  ],
});

const marken = (text: string) => text.match(/^\[Stelle: .*\]$/gm);

function auszug(repo: string, ...args: string[]): { text: string; code: number; stderr: string } {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  const r = brainCli(repo, "auszug", e.fassung, ...args);
  return {
    code: r.code,
    stderr: r.stderr,
    text: args.length > 0 ? r.stdout : r.code === 0 ? lies(repo, r.stdout.trim()) : "",
  };
}

/** Setzt das Verschlüsselungs-Kennzeichen (Mobipocket-DRM) im PalmDOC-Kopf der ersten Datensatz-Gruppe. */
function mitDrm(mobi: Buffer): Buffer {
  const kopie = Buffer.from(mobi);
  const datensatz0 = kopie.readUInt32BE(78);
  kopie.writeUInt16BE(2, datensatz0 + 12);
  return kopie;
}

/** Das alte MOBI-6-Format kennt kein verschachteltes Inhaltsverzeichnis (flache Liste); AZW3 behält die Gliederung. */
const STELLEN = {
  mobi: [
    "[Stelle: Kapitel 1 – Einstieg]",
    "[Stelle: Kapitel 2 – Grundlagen]",
    "[Stelle: Kapitel 3 – Praxis]",
    "[Stelle: Kapitel 4 – Ausblick]",
  ],
  azw3: [
    "[Stelle: Kapitel 1 – Einstieg]",
    "[Stelle: Kapitel 1.1 – Grundlagen]",
    "[Stelle: Kapitel 1.2 – Praxis]",
    "[Stelle: Kapitel 2 – Ausblick]",
  ],
};

for (const endung of ["mobi", "azw3"] as const) {
  const adapter = endung;
  test(`auszug einer ${endung.toUpperCase()} sollte Kapitelstellen und Metadaten wie das EPUB liefern`, () => {
    const repo = neuesRepo({ [`raw/buch.${endung}`]: daten(`beispiel.${endung}`) });

    const { text, code, stderr } = auszug(repo);

    assert.equal(code, 0, stderr);
    assert.deepEqual(marken(text), STELLEN[endung]);
    assert.match(text, new RegExp(`adapter=${adapter} v\\d+`));
    assert.match(text, /<!-- Titel: Beispielbuch -->/);
    assert.match(text, /<!-- Autor: Erika Muster -->/);
    assert.match(text, /<!-- Sprache: de -->/);
    assert.match(text, /Text A2\./);
  });

  test(`auszug einer ${endung.toUpperCase()} sollte eine Kapitelstelle mit ihrem Text liefern`, () => {
    const repo = neuesRepo({ [`raw/buch.${endung}`]: daten(`beispiel.${endung}`) });

    const { text } = auszug(repo, "--stelle", "Kapitel 2");

    assert.match(text, endung === "azw3" ? /Text B\./ : /Text A1\./);
    assert.doesNotMatch(text, /Text A2\./);
  });

  test(`auszug einer ${endung.toUpperCase()} sollte die Fassung unverändert lassen und kein EPUB zurücklassen`, () => {
    const original = daten(`beispiel.${endung}`);
    const repo = neuesRepo({ [`raw/buch.${endung}`]: original });

    auszug(repo);

    const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
    assert.deepEqual(readFileSync(`${repo}/${e.fassung}`), original);
    const dateien = readdirSync(repo, { recursive: true, encoding: "utf8" });
    assert.deepEqual(
      dateien.filter((d) => d.endsWith(".epub")),
      [],
    );
  });

  test(`auszug einer ${endung.toUpperCase()} sollte bei beschädigter Datei klar mit Exit-Code 3 scheitern und nichts anlegen`, () => {
    const repo = neuesRepo({ [`raw/kaputt.${endung}`]: "kein Kindle-Buch" });

    const { code, stderr } = auszug(repo);

    assert.equal(code, 3);
    assert.match(stderr, new RegExp(`${endung.toUpperCase()}-Datei nicht lesbar`));
    assert.doesNotMatch(stderr, /at .*\.ts:\d+/);
    assert.equal(gibtEs(repo, ".brain/auszuege"), false);
  });
}

test("auszug einer DRM-geschützten MOBI sollte klar melden, dass die Engine kein DRM entfernt, und nichts anlegen", () => {
  const repo = neuesRepo({ "raw/drm.mobi": mitDrm(daten("beispiel.mobi")) });

  const { code, stderr } = auszug(repo);

  assert.equal(code, 3);
  assert.match(stderr, /MOBI-Datei ist durch DRM geschützt.*entfernt kein DRM/);
  assert.equal(gibtEs(repo, ".brain/auszuege"), false);
});

test("auszug einer AZW3 sollte dieselben Kapitelstellen wie ihr EPUB liefern", () => {
  const ausAzw3 = auszug(neuesRepo({ "raw/buch.azw3": daten("beispiel.azw3") })).text;
  const ausEpub = auszug(neuesRepo({ "raw/buch.epub": BEISPIEL_EPUB })).text;

  assert.deepEqual(marken(ausAzw3), marken(ausEpub));
});

test("umwandlungsFehler sollte fehlendes Werkzeug, DRM, Zeitüberschreitung und Fehlertext unterscheiden", () => {
  const fehlt = umwandlungsFehler({ code: "ENOENT" }, "MOBI");
  const drm = umwandlungsFehler({ code: 2, stderr: "Datei ist verschlüsselt (DRM)" }, "AZW3");
  const frist = umwandlungsFehler({ code: 1, killed: true }, "MOBI");
  const text = umwandlungsFehler({ code: 3, stderr: "Book is broken\n" }, "MOBI");
  const leer = umwandlungsFehler({ code: 3 }, "MOBI");

  assert.match(fehlt.message, /Umwandlungswerkzeug fehlt/);
  assert.match(drm.message, /AZW3-Datei ist durch DRM geschützt.*entfernt kein DRM/);
  assert.match(frist.message, /Zeitüberschreitung/);
  assert.equal(text.message, "MOBI-Datei nicht lesbar (Book is broken).");
  assert.match(leer.message, /unbekannter Fehler/);
  for (const f of [fehlt, drm, frist, text, leer]) assert.equal(f.code, 3);
});
