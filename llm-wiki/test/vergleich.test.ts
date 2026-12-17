// ./brain vergleich: Unterschied zwischen den Auszügen zweier Fassungen einer Quelle
// und die Seiten, deren Belege davon betroffen sind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Stelle = { stelle: string; status: string; vorher?: string; entfernt: string[]; hinzugefuegt: string[] };
type Beleg = { id: string; resource: string; stelle: string; status: string; neueStelle?: string };
type Ergebnis = {
  quelle: string;
  vorige: string;
  fassung: string;
  unveraendert: number;
  stellen: Stelle[];
  seiten: { seite: string; betroffen: boolean; belege: Beleg[] }[];
};
type Eintrag = { quelle: string; fassung: string; vorige?: string };

/** Erste Fassung: Abschnitte 1 (mit 1.1, 1.2), 2 und 3. */
const ALT = `# Termine

Der Workshop fand am 12.03.2026 statt.

## Teilnehmende

Es nahmen 14 Personen teil.

## Ziele

Leitsatz: „Wissen vor Werkzeug“.

# Systeme

Es gibt 3 Systeme.

# Altlasten

Das Archiv wird abgelöst.
`;

/** Zweite Fassung: 1.1 geändert, „Altlasten“ entfernt, „Risiken“ neu, „Systeme“ unverändert. */
const NEU = `# Termine

Der Workshop fand am 12.03.2026 statt.

## Teilnehmende

Es nahmen 16 Personen teil.
Zwei kamen online dazu.

## Ziele

Leitsatz: „Wissen vor Werkzeug“.

# Systeme

Es gibt 3 Systeme.

# Risiken

Der Betrieb endet 2027.
`;

/** Repo mit zwei Fassungen der Quelle „workshop“; liefert beide Fassungspfade. */
function zweiFassungen(seiten: Record<string, string> = {}): { repo: string; alt: string; neu: string } {
  const repo = neuesRepo({ "raw/workshop.md": ALT });
  const [erste] = brainCliJson<Eintrag[]>(repo, "fassungen");
  schreibe(repo, { "raw/workshop.md": NEU });
  const [zweite] = brainCliJson<Eintrag[]>(repo, "fassungen");
  const ersetzt = Object.fromEntries(Object.entries(seiten).map(([p, t]) => [p, t.replaceAll("ALT", erste.fassung)]));
  schreibe(repo, ersetzt);
  return { repo, alt: erste.fassung, neu: zweite.fassung };
}

test("vergleich <quelle> → geänderte, entfernte und hinzugefügte Stellen mit ihren Zeilen", () => {
  const { repo, alt, neu } = zweiFassungen();

  const e = brainCliJson<Ergebnis>(repo, "vergleich", "workshop");

  assert.equal(e.quelle, "workshop");
  assert.equal(e.vorige, alt);
  assert.equal(e.fassung, neu);
  assert.deepEqual(e.stellen, [
    {
      stelle: "Abschnitt 1.1 – Teilnehmende",
      status: "geändert",
      entfernt: ["Es nahmen 14 Personen teil."],
      hinzugefuegt: ["Es nahmen 16 Personen teil.", "Zwei kamen online dazu."],
    },
    { stelle: "Abschnitt 3 – Risiken", status: "hinzugefügt", entfernt: [], hinzugefuegt: ["Der Betrieb endet 2027."] },
    {
      stelle: "Abschnitt 3 – Altlasten",
      status: "entfernt",
      entfernt: ["Das Archiv wird abgelöst."],
      hinzugefuegt: [],
    },
  ]);
  assert.equal(e.unveraendert, 3);
});

function seite(belege: [string, string, string?][]): string {
  const sources = belege
    .map(([id, stelle, resource]) => `  - id: ${id}\n    resource: ${resource ?? "ALT"}\n    x-brain-stelle: ${stelle}`)
    .join("\n");
  return `---\ntype: fachbegriff\ntitle: T\ndescription: D\nsources:\n${sources}\ngenerated:\n  by: test/0\n  at: 2026-01-01T00:00:00Z\n---\n\nText.\n`;
}

test("vergleich → Seiten mit Belegen auf die vorige Fassung; betroffen, wenn eine belegte Stelle sich geändert hat", () => {
  const { repo, alt } = zweiFassungen({
    "content/quellen/workshop.md": seite([
      ["ws-termin", "Abschnitt 1 – Termine"],
      ["ws-tn", "Abschnitt 1.1"],
      ["ws-sys", "Abschnitt 2 – Systeme"],
      ["ws-alt", "Abschnitt 3"],
    ]),
    "content/komponenten/systeme.md": seite([["sys", "Abschnitt 2"]]),
    "content/fremd.md": seite([["f", "Seite 1", "raw/fassungen/andere/000000000000.pdf"]]),
  });

  const e = brainCliJson<Ergebnis>(repo, "vergleich", "workshop");

  assert.deepEqual(e.seiten, [
    {
      seite: "content/komponenten/systeme.md",
      betroffen: false,
      belege: [{ id: "sys", resource: alt, stelle: "Abschnitt 2", status: "unverändert" }],
    },
    {
      seite: "content/quellen/workshop.md",
      betroffen: true,
      belege: [
        { id: "ws-termin", resource: alt, stelle: "Abschnitt 1 – Termine", status: "geändert" },
        { id: "ws-tn", resource: alt, stelle: "Abschnitt 1.1", status: "geändert" },
        { id: "ws-sys", resource: alt, stelle: "Abschnitt 2 – Systeme", status: "unverändert" },
        { id: "ws-alt", resource: alt, stelle: "Abschnitt 3", status: "entfernt" },
      ],
    },
  ]);
});

test("vergleich → umnummerierte Stelle mit gleichem Text: Beleg verschoben, mit neuer Stelle", () => {
  const repo = neuesRepo({ "raw/notiz.md": "# Ziele\n\nDrei Ziele.\n" });
  brainCliJson(repo, "fassungen");
  schreibe(repo, { "raw/notiz.md": "# Einleitung\n\nNeu.\n\n# Ziele\n\nDrei Ziele.\n" });
  const [zweite] = brainCliJson<(Eintrag & { vorige: string })[]>(repo, "fassungen");
  schreibe(repo, { "content/ziele.md": seite([["z", "Abschnitt 1 – Ziele", zweite.vorige]]) });

  const e = brainCliJson<Ergebnis>(repo, "vergleich", "notiz");

  assert.deepEqual(e.seiten[0].belege, [
    {
      id: "z",
      resource: zweite.vorige,
      stelle: "Abschnitt 1 – Ziele",
      status: "verschoben",
      neueStelle: "Abschnitt 2 – Ziele",
    },
  ]);
  assert.equal(e.seiten[0].betroffen, false, "gleicher Inhalt: der Beleg auf die alte Fassung bleibt gültig");
});

test("vergleich → nur umsortierte Zeilen: Stelle umsortiert, Beleg unverändert, Seite nicht betroffen", () => {
  const repo = neuesRepo({ "raw/liste.md": "# Systeme\n\n- Beta\n- Alpha\n- Gamma\n" });
  brainCliJson(repo, "fassungen");
  schreibe(repo, { "raw/liste.md": "# Systeme\n\n- Alpha\n- Beta\n- Gamma\n" });
  const [zweite] = brainCliJson<(Eintrag & { vorige: string })[]>(repo, "fassungen");
  schreibe(repo, { "content/systeme.md": seite([["s", "Abschnitt 1", zweite.vorige]]) });

  const e = brainCliJson<Ergebnis>(repo, "vergleich", "liste");

  assert.deepEqual(e.stellen, [
    { stelle: "Abschnitt 1 – Systeme", status: "umsortiert", entfernt: [], hinzugefuegt: [] },
  ]);
  assert.deepEqual(e.seiten, [
    {
      seite: "content/systeme.md",
      betroffen: false,
      belege: [{ id: "s", resource: zweite.vorige, stelle: "Abschnitt 1", status: "unverändert" }],
    },
  ]);
});

test("vergleich → umbenannte und umnummerierte Stelle mit gleichem Text: verschoben statt entfernt + hinzugefügt", () => {
  const repo = neuesRepo({ "raw/notiz.md": "# Ziele\n\nDrei Ziele.\n" });
  brainCliJson(repo, "fassungen");
  schreibe(repo, { "raw/notiz.md": "# Vorwort\n\nNeu.\n\n# Zielbild\n\nDrei Ziele.\n" });
  const [zweite] = brainCliJson<(Eintrag & { vorige: string })[]>(repo, "fassungen");
  schreibe(repo, { "content/ziele.md": seite([["z", "Abschnitt 1", zweite.vorige]]) });

  const e = brainCliJson<Ergebnis>(repo, "vergleich", "notiz");

  assert.deepEqual(e.stellen, [
    { stelle: "Abschnitt 1 – Vorwort", status: "hinzugefügt", entfernt: [], hinzugefuegt: ["Neu."] },
    {
      stelle: "Abschnitt 2 – Zielbild",
      status: "verschoben",
      vorher: "Abschnitt 1 – Ziele",
      entfernt: [],
      hinzugefuegt: [],
    },
  ]);
  assert.deepEqual(e.seiten[0].belege, [
    { id: "z", resource: zweite.vorige, stelle: "Abschnitt 1", status: "verschoben", neueStelle: "Abschnitt 2" },
  ]);
});

test("vergleich sollte bei einem Beleg auf eine umbenannte und zugleich geänderte Stelle den Status geändert mit neuer Stelle liefern", () => {
  const repo = neuesRepo({ "raw/notiz.md": "# Ziele\n\nDrei Ziele.\nZweites Ziel.\n" });
  brainCliJson(repo, "fassungen");
  schreibe(repo, { "raw/notiz.md": "# Zielbild\n\nDrei Ziele.\nNeues Ziel.\n" });
  const [zweite] = brainCliJson<(Eintrag & { vorige: string })[]>(repo, "fassungen");
  schreibe(repo, { "content/ziele.md": seite([["z", "Abschnitt 1 – Ziele", zweite.vorige]]) });

  const e = brainCliJson<Ergebnis>(repo, "vergleich", "notiz");

  assert.deepEqual(e.seiten[0].belege, [
    {
      id: "z",
      resource: zweite.vorige,
      stelle: "Abschnitt 1 – Ziele",
      status: "geändert",
      neueStelle: "Abschnitt 1 – Zielbild",
    },
  ]);
  assert.equal(e.seiten[0].betroffen, true);
});

test("vergleich mit zwei Fassungen als Argument; Quelle mit nur einer Fassung → Abbruch", () => {
  const { repo, alt, neu } = zweiFassungen();
  assert.equal(brainCliJson<Ergebnis>(repo, "vergleich", alt, neu).stellen.length, 3);

  const einzeln = neuesRepo({ "raw/notiz.md": "# A\n\nx\n" });
  brainCliJson(einzeln, "fassungen");
  const r = brainCli(einzeln, "vergleich", "notiz");
  assert.equal(r.code, 2);
  assert.match(r.stderr, /nur eine Fassung/);
});

test("vergleich mit zwei Fassungen ohne gemeinsame Quelle → Abbruch; mit drei Argumenten → Aufruf-Hinweis", () => {
  const repo = neuesRepo();

  const unbekannt = brainCli(repo, "vergleich", "raw/fassungen/a/x.md", "raw/fassungen/b/y.md");
  const zuviele = brainCli(repo, "vergleich", "a", "b", "c");

  assert.notEqual(unbekannt.code, 0);
  assert.match(unbekannt.stderr, /Keine Quelle mit beiden Fassungen/);
  assert.notEqual(zuviele.code, 0);
  assert.match(zuviele.stderr, /Aufruf: \.\/brain vergleich/);
});
