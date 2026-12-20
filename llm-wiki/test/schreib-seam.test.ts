// Schreib-Seam (Spec #195, Ticket #198): legeFassungAb legt eine neue Fassung je gewähltem
// Ablage-Modus ab — referenz (keine Bytes ins Repo, Default bei extern:…), kopie (Bytes wie
// bisher nach raw/fassungen/<id>/<hash12>.<ext>) oder inhalt (nur extrahierter Inhalt als
// Markdown in raw/). Der Modus steht pro Eintrag in .local/externe-quellen.txt (ablage:<modus>),
// ein --ablage <modus> pro Lauf überschreibt ihn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Abbruch } from "../src/abbruch.ts";
import { legeFassungAb, standardModus } from "../src/quellen/ablage.ts";
import { ladeEintraege } from "../src/quellen/extern.ts";
import { type Quelle, type Register, externerOrt, pruefsumme, speichereRegister } from "../src/quellen/register.ts";
import { brainCli, brainCliJson, gibtEs, lies, neuesRepo } from "./hilfen.ts";

type Eintrag = { quelle: string; pfad: string; status: string; fassung: string; vorige?: string };
type RegisterJson = {
  quellen: { id: string; pfad: string; fassungen: { pruefsumme: string; datei: string; ablage?: string }[] }[];
};

const TEXT = "# Protokoll\n\nDer Workshop fand am 12.03.2026 statt.\n";

/** Externer Ordner außerhalb des Test-Repos. */
function externerOrdner(dateien: Record<string, string>): string {
  const ordner = mkdtempSync(join(tmpdir(), "schreib-seam-extern-"));
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ordner, pfad)), { recursive: true });
    writeFileSync(join(ordner, pfad), inhalt);
  }
  return ordner;
}

/** Quelle mit externem Original (Ordner-Eintrag). */
function externeQuelle(rel: string): Quelle {
  return { id: "externes", pfad: externerOrt("ablage", pruefsumme(rel).slice(0, 12)), fassungen: [] };
}

function registerMit(quelle: Quelle): Register {
  return { quellen: [quelle] };
}

test("legeFassungAb sollte im Modus referenz keine Bytes nach raw/ schreiben, aber eine registrierte Fassung mit ablage „referenz“ erzeugen", async () => {
  const repo = neuesRepo();
  const quelle = externeQuelle("notiz.md");
  const register = registerMit(quelle);

  const fassung = await legeFassungAb(repo, register, quelle, Buffer.from(TEXT), "referenz", ".md");

  assert.equal(fassung.ablage, "referenz");
  assert.equal(fassung.pruefsumme, pruefsumme(TEXT));
  assert.match(fassung.datei, /^raw\/fassungen\/externes\/[0-9a-f]{12}\.md$/);
  assert.equal(gibtEs(repo, fassung.datei), false, "keine Bytes in raw/");
  assert.equal(gibtEs(repo, "raw/fassungen"), false);
  assert.deepEqual(quelle.fassungen, [fassung]);
  speichereRegister(repo, register);
  const geladen = JSON.parse(lies(repo, "raw/quellenregister.json")) as RegisterJson;
  assert.equal(geladen.quellen[0].fassungen[0].ablage, "referenz");
});

test("legeFassungAb sollte im Modus kopie die Bytes wie bisher nach raw/fassungen/<id>/<hash12>.<ext> schreiben", async () => {
  const repo = neuesRepo();
  const quelle = externeQuelle("notiz.md");
  const register = registerMit(quelle);

  const fassung = await legeFassungAb(repo, register, quelle, Buffer.from(TEXT), "kopie", ".md");

  assert.equal(fassung.ablage, "kopie");
  assert.equal(lies(repo, fassung.datei), TEXT);
});

test("legeFassungAb sollte im Modus inhalt nur Prüfsumme und extrahierten Inhalt als Markdown in raw/ schreiben", async () => {
  const repo = neuesRepo();
  const quelle = externeQuelle("notiz.md");
  const register = registerMit(quelle);

  const fassung = await legeFassungAb(repo, register, quelle, Buffer.from(TEXT), "inhalt", ".md");

  assert.equal(fassung.ablage, "inhalt");
  assert.match(fassung.datei, /^raw\/fassungen\/externes\/[0-9a-f]{12}\.md$/);
  const inhalt = lies(repo, fassung.datei);
  assert.ok(inhalt.includes("# Protokoll"), inhalt);
  assert.ok(inhalt.includes("Der Workshop fand am 12.03.2026 statt."), inhalt);
  assert.notEqual(inhalt, TEXT, "der extrahierte Inhalt ist Markdown mit Stellenmarken, nicht die Rohdatei");
  assert.equal(gibtEs(repo, fassung.datei.replace(/\.md$/, ".txt")), false);
});

test("legeFassungAb sollte referenz bei einer Quelle ohne extern:…-Pfad ablehnen, damit keine Bytes verloren gehen", async () => {
  const repo = neuesRepo();
  const quelle: Quelle = { id: "lokal", pfad: "raw/lokal.md", fassungen: [] };

  await assert.rejects(
    legeFassungAb(repo, registerMit(quelle), quelle, Buffer.from(TEXT), "referenz", ".md"),
    (e: unknown) => e instanceof Abbruch && /extern/.test((e as Error).message),
  );
  assert.equal(gibtEs(repo, "raw/fassungen"), false);
});

test("standardModus sollte bei extern:… „referenz“ liefern, mit ablage:<modus> im Eintrag dessen Modus, sonst „kopie“", () => {
  const ordner = externerOrdner({ "a.md": "a\n" });
  const repo = neuesRepo({
    ".local/externe-quellen.txt": `ablage ${ordner}\nkopie-eintrag ablage:kopie ${ordner}\ninhalt-eintrag ablage:inhalt ${ordner}\n`,
  });

  assert.equal(standardModus(repo, externerOrt("ablage")), "referenz");
  assert.equal(standardModus(repo, externerOrt("kopie-eintrag")), "kopie");
  assert.equal(standardModus(repo, externerOrt("inhalt-eintrag")), "inhalt");
  assert.equal(standardModus(repo, "raw/irgendwas.md"), "kopie");
});

test("ladeEintraege sollte alte Zeilen ohne ablage:… unverändert lesen (abwärtskompatibel)", () => {
  const ordner = externerOrdner({ "a.md": "a\n", "b.md": "b\n" });
  const repo = neuesRepo({
    ".local/externe-quellen.txt": `# Kommentar\nablage ${join(ordner, "a.md")}\nvariante variante-von:ablage ${join(ordner, "b.md")}\n`,
  });

  const eintraege = ladeEintraege(repo);

  assert.deepEqual(
    eintraege.map((e) => [e.name, e.modus, e.variante]),
    [
      ["ablage", undefined, undefined],
      ["variante", undefined, "ablage"],
    ],
  );
});

test("fassungen --extern sollte eine externe Quelle standardmäßig als Referenz erfassen: keine Bytes in raw/, aber eine gültige, belegbare Fassung", () => {
  const ordner = externerOrdner({ "protokoll.md": TEXT });
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${ordner}\n` });

  const [e] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");

  assert.equal(e.status, "neu");
  assert.match(e.fassung, /^raw\/fassungen\/ablage\/[0-9a-f]{12}\.md$/);
  assert.equal(gibtEs(repo, e.fassung), false, "Referenz-Modus: keine Bytes in raw/");
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as RegisterJson;
  const quelle = register.quellen.find((q) => q.id === "ablage")!;
  assert.equal(quelle.fassungen[0].ablage, "referenz");
  assert.equal(quelle.fassungen[0].pruefsumme, pruefsumme(TEXT));
  assert.doesNotMatch(lies(repo, "raw/quellenregister.json"), /schreib-seam-extern|protokoll\.md/);

  // Belegbar: der Auszug löst die Fassung on-demand über das externe Original auf (Lese-Seam).
  const r = brainCli(repo, "auszug", e.fassung);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(lies(repo, r.stdout.trim()).includes("12.03.2026"));
});

test("fassungen --extern sollte mit ablage:kopie im Eintrag die Bytes wie bisher nach raw/ schreiben (Kopie-Modus unverändert)", () => {
  const ordner = externerOrdner({ "notiz.md": "alt\n" });
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ablage:kopie ${ordner}\n` });

  const [erste] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");

  assert.equal(lies(repo, erste.fassung), "alt\n");
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as RegisterJson;
  assert.equal(register.quellen[0].fassungen[0].ablage, "kopie");

  writeFileSync(join(ordner, "notiz.md"), "neu\n");
  const [zweite] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");

  assert.equal(zweite.status, "geändert");
  assert.equal(lies(repo, erste.fassung), "alt\n");
  assert.equal(lies(repo, zweite.fassung), "neu\n");
});

test("fassungen sollte --ablage kopie pro Lauf über den Eintrag/default setzen (CLI-Override)", () => {
  const ordner = externerOrdner({ "notiz.md": TEXT });
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${ordner}\n` });

  const [e] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "--ablage", "kopie");

  assert.equal(lies(repo, e.fassung), TEXT);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as RegisterJson;
  assert.equal(register.quellen[0].fassungen[0].ablage, "kopie");
});

test("fassungen sollte --ablage referenz pro Lauf einen ablage:kopie-Eintrag überschreiben", () => {
  const ordner = externerOrdner({ "notiz.md": TEXT });
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ablage:kopie ${ordner}\n` });

  const [e] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "--ablage", "referenz");

  assert.equal(gibtEs(repo, e.fassung), false);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as RegisterJson;
  assert.equal(register.quellen[0].fassungen[0].ablage, "referenz");
});

test("fassungen sollte im Modus inhalt nur Hash + extrahierten Inhalt in raw/ legen, die Fassung bleibt über das Original lesbar", () => {
  const ordner = externerOrdner({ "protokoll.md": TEXT });
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${ordner}\n` });

  const [e] = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "--ablage", "inhalt");

  assert.equal(gibtEs(repo, e.fassung), true);
  const inhalt = lies(repo, e.fassung);
  assert.ok(inhalt.includes("12.03.2026"), inhalt);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as RegisterJson;
  const fassung = register.quellen[0].fassungen[0];
  assert.equal(fassung.ablage, "inhalt");
  assert.equal(fassung.pruefsumme, pruefsumme(TEXT), "Prüfsumme des Originals, nicht des Extrakts");

  const r = brainCli(repo, "auszug", e.fassung);
  assert.equal(r.code, 0, r.stderr);
});

test("fassungen sollte --ablage referenz ohne --extern abbrechen (bei raw/ lägen sonst keine Bytes mehr vor)", () => {
  const repo = neuesRepo({ "raw/notiz.md": "Text\n" });

  const r = brainCli(repo, "fassungen", "--ablage", "referenz");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /--ablage referenz/);
  assert.match(r.stderr, /--extern/);
  assert.equal(gibtEs(repo, "raw/fassungen"), false);
});

test("fassungen sollte einen ungültigen --ablage-Wert abbrechen", () => {
  const repo = neuesRepo({ "raw/notiz.md": "Text\n" });

  const r = brainCli(repo, "fassungen", "--ablage", "quatsch");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /--ablage/);
  assert.match(r.stderr, /referenz|kopie|inhalt/);
  assert.equal(gibtEs(repo, "raw/quellenregister.json"), false);
});

test("fassungen sollte einen ungültigen ablage:…-Wert im Eintrag mit Zeilennummer abbrechen", () => {
  const ordner = externerOrdner({ "a.md": "a\n" });
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${ordner}\nkaputt ablage:quatsch ${ordner}\n` });

  const r = brainCli(repo, "fassungen", "--extern");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /Zeile 2/);
  assert.match(r.stderr, /ablage:quatsch/);
});
