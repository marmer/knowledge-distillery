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

test("auszug einer EPUB mit --ohne-unterstellen → nur eigener Text des Kapitels", () => {
  const repo = neuesRepo({ "raw/buch.epub": VERSCHACHTELT });

  const eigen = auszug(repo, "--stelle", "Kapitel 1", "--ohne-unterstellen").stdout;

  assert.match(eigen, /Text A\./);
  assert.doesNotMatch(eigen, /Text A1\.|Text A2\./);
  assert.deepEqual(marken(eigen), ["[Stelle: Kapitel 1 – Einstieg]"]);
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

  assert.equal(r.code, 3, r.stderr);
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

  assert.equal(drm.code, 3, drm.stderr);
  assert.equal(drm.stdout, "");
  assert.match(drm.stderr, /DRM/);
  assert.equal(ok.code, 0, ok.stderr);
});

test("auszug einer EPUB mit nicht lesbarer encryption.xml → wie geschützt/kaputt (Exit 3), nichts angelegt", () => {
  const repo = neuesRepo({
    "raw/x.epub": epub({
      kapitel: [{ datei: "a.xhtml", html: "<p>Text.</p>" }],
      zusatz: { "META-INF/encryption.xml": "das ist kein XML" },
    }),
  });

  const r = brainCli(repo, "auszug", fassungVon(repo));

  assert.equal(r.code, 3);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /encryption\.xml/);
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

const DEUTSCH =
  "<p>Der Kern des Buches ist nicht die Technik, sondern die Frage, wie ein Team mit der Arbeit umgeht und was es dabei lernt. Es wird gezeigt, dass die Ergebnisse von der Zusammenarbeit abhängen und nicht von einzelnen Werkzeugen. Wenn die Teams das verstehen, werden sie besser, und auch die Kunden sind damit zufrieden.</p>";
const ENGLISCH =
  "<p>The core of this book is not the technology, but the question of how a team deals with the work and what it learns from it. It shows that the results depend on the collaboration and not on single tools. When the teams understand this, they will get better, and the customers are happy with it as well.</p>";

function kopfVon(text: string): string[] {
  return text.split("\n").filter((z) => /^<!-- (Titel|Autor|Sprache): /.test(z));
}

test("auszug einer EPUB sollte Titel, Autor und Sprache aus den Metadaten im Kopf nennen", () => {
  const buch = epub({
    kapitel: [{ datei: "a.xhtml", html: `<h1>Eins</h1>${DEUTSCH}` }],
    metadaten: { titel: "Das Buch", autor: ["Anna Beispiel", "Bernd Muster"], sprache: "de" },
  });
  const repo = neuesRepo({ "raw/buch.epub": buch });

  const { text } = auszug(repo);

  assert.deepEqual(kopfVon(text), [
    "<!-- Titel: Das Buch -->",
    "<!-- Autor: Anna Beispiel, Bernd Muster -->",
    "<!-- Sprache: de -->",
  ]);
  assert.match(text, /^<!-- Auszug: .* adapter=epub v2 -->\n<!-- Titel/);
});

test("auszug einer EPUB sollte bei falscher Metadatensprache die Textsprache nennen", () => {
  const falsch = epub({
    kapitel: [{ datei: "a.xhtml", html: `<h1>Eins</h1>${DEUTSCH}` }],
    metadaten: { titel: "T", sprache: "en-US" },
  });
  const richtig = epub({
    kapitel: [{ datei: "a.xhtml", html: `<h1>One</h1>${ENGLISCH}` }],
    metadaten: { titel: "T", sprache: "en-US" },
  });

  const a = auszug(neuesRepo({ "raw/falsch.epub": falsch })).text;
  const b = auszug(neuesRepo({ "raw/richtig.epub": richtig })).text;

  assert.deepEqual(kopfVon(a), ["<!-- Titel: T -->", "<!-- Sprache: de -->"]);
  assert.deepEqual(kopfVon(b), ["<!-- Titel: T -->", "<!-- Sprache: en-US -->"]);
});

test("auszug einer EPUB sollte bei kurzem oder unklarem Text die Metadatensprache behalten, ohne Metadaten keine Kopfzeilen", () => {
  const kurz = epub({
    kapitel: [{ datei: "a.xhtml", html: "<p>Der Text.</p>" }],
    metadaten: { sprache: "fr" },
  });
  const ohne = epub({ kapitel: [{ datei: "a.xhtml", html: "<p>Text.</p>" }] });

  assert.deepEqual(kopfVon(auszug(neuesRepo({ "raw/kurz.epub": kurz })).text), ["<!-- Sprache: fr -->"]);
  assert.deepEqual(kopfVon(auszug(neuesRepo({ "raw/ohne.epub": ohne })).text), []);
});

test("auszug einer EPUB sollte einen Titel mit Kommentarende nicht den Kopf aufbrechen lassen", () => {
  const buch = epub({
    kapitel: [{ datei: "a.xhtml", html: "<p>Text.</p>" }],
    metadaten: { titel: "A --&gt; B" },
  });

  const { text } = auszug(neuesRepo({ "raw/buch.epub": buch }));

  assert.deepEqual(
    kopfVon(text),
    ["<!-- Titel: A ->; B -->"].map((z) => z.replace("->;", "->")),
  );
});

test("auszug einer EPUB mit flachem Inhaltsverzeichnis sollte Unterstellen aus Dokument-Überschriften bilden", () => {
  const repo = neuesRepo({
    "raw/flach-toc.epub": epub({
      kapitel: [
        {
          datei: "a.xhtml",
          html: "<h1>Kapitel A</h1><p>Text A.</p><h2>Grundlagen</h2><p>Text A1.</p><h2>Praxis</h2><p>Text A2.</p>",
        },
        { datei: "b.xhtml", html: "<h1>Kapitel B</h1><p>Text B.</p>" },
      ],
      verzeichnis: [
        { titel: "Kapitel A", href: "a.xhtml" },
        { titel: "Kapitel B", href: "b.xhtml" },
      ],
    }),
  });

  const { text } = auszug(repo);

  assert.deepEqual(marken(text), [
    "[Stelle: Kapitel 1 – Kapitel A]",
    "[Stelle: Kapitel 1.1 – Grundlagen]",
    "[Stelle: Kapitel 1.2 – Praxis]",
    "[Stelle: Kapitel 2 – Kapitel B]",
  ]);
});

test("auszug einer EPUB mit wenigen Verzeichniseinträgen aber vielen Überschriften sollte Unterstellen aus Überschriften bilden", () => {
  const repo = neuesRepo({
    "raw/defekt-ncx.epub": epub({
      kapitel: [
        {
          datei: "a.xhtml",
          html: "<h1>Teil A</h1><p>Text A.</p><h2>Abschnitt 1</h2><p>A1.</p><h2>Abschnitt 2</h2><p>A2.</p><h2>Abschnitt 3</h2><p>A3.</p>",
        },
      ],
      verzeichnis: [{ titel: "Teil A", href: "a.xhtml" }],
    }),
  });

  const { text } = auszug(repo);

  assert.deepEqual(marken(text), [
    "[Stelle: Kapitel 1 – Teil A]",
    "[Stelle: Kapitel 1.1 – Abschnitt 1]",
    "[Stelle: Kapitel 1.2 – Abschnitt 2]",
    "[Stelle: Kapitel 1.3 – Abschnitt 3]",
  ]);
});
