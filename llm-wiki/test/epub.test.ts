// Adapter für EPUB: Kapitelstellen nach Inhaltsverzeichnis, über `./brain auszug` und `./brain pruefen`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { zip } from "./docx.ts";
import { epub } from "./epub.ts";
import { lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

function fassungVon(repo: string): string {
  const [e] = brainCliJson<{ fassung: string }[]>(repo, "fassungen");
  return e.fassung;
}

function auszug(repo: string, ...args: string[]): { text: string; stdout: string } {
  const r = brainCli(repo, "auszug", fassungVon(repo), ...args);
  assert.equal(r.code, 0, r.stderr);
  return { stdout: r.stdout, text: args.length > 0 ? r.stdout : lies(repo, r.stdout.trim()) };
}

const marken = (text: string) => text.match(/^\[Stelle: .*\]$/gm);

const VERSCHACHTELT = epub({
  kapitel: [
    {
      datei: "a.xhtml",
      html: '<h1>Einstieg</h1><p>Text A.</p><h2 id="x">Grundlagen</h2><p>Text A1.</p><h2 id="y">Praxis</h2><p>Text A2.</p>',
    },
    { datei: "b.xhtml", html: "<h1>Ausblick</h1><p>Text B.</p>" },
  ],
  verzeichnis: [
    {
      titel: "Einstieg",
      href: "a.xhtml",
      unter: [
        { titel: "Grundlagen", href: "a.xhtml#x" },
        { titel: "Praxis", href: "a.xhtml#y" },
      ],
    },
    { titel: "Ausblick", href: "b.xhtml" },
  ],
});

test("auszug einer EPUB mit verschachteltem Inhaltsverzeichnis → hierarchische Kapitelstellen", () => {
  const repo = neuesRepo({ "raw/buch.epub": VERSCHACHTELT });

  const { text } = auszug(repo);

  assert.deepEqual(marken(text), [
    "[Stelle: Kapitel 1 – Einstieg]",
    "[Stelle: Kapitel 1.1 – Grundlagen]",
    "[Stelle: Kapitel 1.2 – Praxis]",
    "[Stelle: Kapitel 2 – Ausblick]",
  ]);
  assert.match(text, /adapter=epub/);
});

test("auszug einer EPUB sollte bei einer Kapitelstelle ihre Unterkapitel umfassen", () => {
  const repo = neuesRepo({ "raw/buch.epub": VERSCHACHTELT });

  const kapitel = auszug(repo, "--stelle", "Kapitel 1").stdout;
  const unter = auszug(repo, "--stelle", "Kapitel 1.2").stdout;

  assert.match(kapitel, /Text A\.[\s\S]*Text A1\.[\s\S]*Text A2\./);
  assert.doesNotMatch(kapitel, /Text B\./);
  assert.match(unter, /Text A2\./);
  assert.doesNotMatch(unter, /Text A1\./);
});

test("auszug einer EPUB sollte ein EPUB2-Inhaltsverzeichnis (NCX) lesen", () => {
  const repo = neuesRepo({
    "raw/alt.epub": epub({
      art: "ncx",
      kapitel: [{ datei: "a.xhtml", html: '<p>Text A.</p><div id="u"><p>Text A1.</p></div>' }],
      verzeichnis: [{ titel: "Anfang", href: "a.xhtml", unter: [{ titel: "Unten", href: "a.xhtml#u" }] }],
    }),
  });

  const { text } = auszug(repo);

  assert.deepEqual(marken(text), ["[Stelle: Kapitel 1 – Anfang]", "[Stelle: Kapitel 1.1 – Unten]"]);
});

test("auszug einer EPUB mit eigener Nummerierung → Stelle trägt die Nummer aus dem Titel", () => {
  const repo = neuesRepo({
    "raw/nummeriert.epub": epub({
      kapitel: [
        { datei: "a.xhtml", html: "<h1>2 Ausgangslage</h1><p>Text A.</p><h2>2.1 Schnittstellen</h2><p>Text B.</p>" },
        { datei: "b.xhtml", html: "<h1>5 Betrieb</h1><p>Text C.</p>" },
      ],
      verzeichnis: [
        { titel: "2 Ausgangslage", href: "a.xhtml", unter: [{ titel: "2.1 Schnittstellen", href: "a.xhtml" }] },
        { titel: "5. Betrieb", href: "b.xhtml" },
      ],
    }),
  });

  const { text } = auszug(repo);

  assert.deepEqual(marken(text), [
    "[Stelle: Kapitel 2 – Ausgangslage]",
    "[Stelle: Kapitel 2.1 – Schnittstellen]",
    "[Stelle: Kapitel 5 – Betrieb]",
  ]);
});

test("auszug einer EPUB ohne Inhaltsverzeichnis → Dokumente in Lesereihenfolge sind die Stellen", () => {
  const repo = neuesRepo({
    "raw/flach.epub": epub({
      kapitel: [
        { datei: "a.xhtml", html: "<h1>Erstens</h1><p>Text A.</p>" },
        { datei: "leer.xhtml", html: "" },
        { datei: "b.xhtml", html: "<p>Text B ohne Überschrift.</p>" },
      ],
    }),
  });

  const { text } = auszug(repo);

  assert.deepEqual(marken(text), ["[Stelle: Kapitel 1 – Erstens]", "[Stelle: Kapitel 2]"]);
  assert.match(text, /Text B ohne/);
});

test("auszug einer EPUB sollte nicht auf Verzeichniseinträge zu unbekannten Dokumenten hereinfallen", () => {
  const repo = neuesRepo({
    "raw/luecke.epub": epub({
      kapitel: [{ datei: "a.xhtml", html: "<p>Text A.</p>" }],
      verzeichnis: [{ titel: "Weg", href: "fehlt.xhtml" }],
    }),
  });

  const { text } = auszug(repo);

  assert.deepEqual(marken(text), ["[Stelle: Kapitel 1]"]);
});

test("auszug einer EPUB sollte Text vor dem ersten Verzeichniseintrag als Kapitel 0 führen", () => {
  const repo = neuesRepo({
    "raw/vorne.epub": epub({
      kapitel: [
        { datei: "titel.xhtml", html: "<p>Titelblatt.</p>" },
        { datei: "a.xhtml", html: "<p>Text A.</p>" },
      ],
      verzeichnis: [{ titel: "Anfang", href: "a.xhtml" }],
    }),
  });

  const { text } = auszug(repo);

  assert.deepEqual(marken(text), ["[Stelle: Kapitel 0]", "[Stelle: Kapitel 1 – Anfang]"]);
});

test("pruefen sollte einen wörtlichen Beleg auf eine EPUB-Stelle bestehen und einen falschen melden", () => {
  const repo = neuesRepo({ "raw/buch.epub": VERSCHACHTELT });
  const fassung = fassungVon(repo);
  const seite = (text: string) =>
    `---\ntype: quelle\ntitle: Buch\ndescription: D\nsources:\n  - id: b\n    resource: ${fassung}\n    x-brain-stelle: Kapitel 1.2\ngenerated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\n${text}[^b]\n\n[^b]: Buch, Kapitel 1.2 – Praxis\n`;

  const befunde = (text: string) => {
    schreibe(repo, { "content/quellen/buch.md": seite(text) });
    assert.equal(brainCli(repo, "aufbereiten").code, 0);
    return JSON.parse(brainCli(repo, "pruefen").stdout) as { regel: string }[];
  };

  assert.deepEqual(befunde("Text A2."), []);
  assert.deepEqual(
    befunde("Text A1.").map((b) => b.regel),
    ["woertlich"],
  );
});

test("auszug einer beschädigten EPUB → klarer Befund statt Absturz", () => {
  const repo = neuesRepo({ "raw/kaputt.epub": "kein zip" });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /EPUB-Datei nicht lesbar/);
  assert.doesNotMatch(r.stderr, /at .*\.ts:\d+/);
});

test("auszug einer DRM-geschützten EPUB → klare Meldung, Schriftverschleierung bleibt erlaubt", () => {
  const verschluesselung = (algorithmus: string) =>
    `<?xml version="1.0"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithmus}"/></enc:EncryptedData></encryption>`;
  const buch = (algorithmus: string) =>
    epub({
      kapitel: [{ datei: "a.xhtml", html: "<p>Text.</p>" }],
      zusatz: { "META-INF/encryption.xml": verschluesselung(algorithmus) },
    });
  const geschuetzt = neuesRepo({ "raw/drm.epub": buch("http://www.w3.org/2001/04/xmlenc#aes128-cbc") });
  const schrift = neuesRepo({ "raw/schrift.epub": buch("http://www.idpf.org/2008/embedding") });

  const drm = brainCli(geschuetzt, "auszug", fassungVon(geschuetzt));
  const ok = brainCli(schrift, "auszug", fassungVon(schrift));

  assert.notEqual(drm.code, 0);
  assert.match(drm.stderr, /DRM/);
  assert.equal(ok.code, 0, ok.stderr);
});

test("auszug einer EPUB ohne Paketdokument oder ohne Text → klare Meldung", () => {
  const ohneContainer = neuesRepo({ "raw/a.epub": zipOhneContainer() });
  const ohneText = neuesRepo({ "raw/b.epub": epub({ kapitel: [{ datei: "a.xhtml", html: "" }] }) });

  const a = brainCli(ohneContainer, "auszug", fassungVon(ohneContainer));
  const b = brainCli(ohneText, "auszug", fassungVon(ohneText));

  assert.match(a.stderr, /EPUB-Datei nicht lesbar \(META-INF\/container\.xml/);
  assert.match(b.stderr, /keinen Text/);
});

function zipOhneContainer(): Buffer {
  return zip({ mimetype: "application/epub+zip" });
}
