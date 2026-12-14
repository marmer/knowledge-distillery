// Herkunft der Quellen (#306): Bestehende Quellen aus raw/ werden per Prüfsumme ihrem Original
// in einer externen Quelle zugeordnet (./brain fassungen --extern); ./brain hinweise meldet Quellen,
// deren Herkunft unbekannt ist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gibtEs, lies, neuesRepo, schreibe, brainCli, brainCliJson } from "./hilfen.ts";

type Eintrag = {
  quelle: string;
  pfad: string;
  status: string;
  fassung?: string;
  vorher?: string;
  entfernt?: string;
  wie?: string;
  original?: string;
};
type Register = { quellen: { id: string; pfad: string; fassungen: { datei: string }[] }[] };
type Hinweis = { regel: string; datei: string; meldung: string };

const PROTOKOLL = "# Termine\n\nDer Workshop fand am 12.03.2026 statt.\n";

/** Externer Ordner außerhalb des Test-Repos. */
function externerOrdner(dateien: Record<string, string>): string {
  const ordner = join(mkdtempSync(join(tmpdir(), "wiki-herkunft-")), "Ablage (Kopie) #1");
  mkdirSync(ordner);
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ordner, pfad)), { recursive: true });
    writeFileSync(join(ordner, pfad), inhalt);
  }
  return ordner;
}

/** Quellenseite mit einem Beleg auf die Fassung. */
function quellenseite(fassung: string): string {
  return `---
type: quelle
title: Workshop
description: Eine Beispielquelle
sources:
  - id: ws-termin
    resource: ${fassung}
    x-brain-stelle: Abschnitt 1 – Termine
generated:
  by: test/0
  at: 2026-01-01T00:00:00Z
---

Der Workshop fand am 12.03.2026 statt.[^ws-termin]

[^ws-termin]: Workshop, Abschnitt 1 – Termine
`;
}

/** Repo mit der als Kopie in raw/ ingestierten Quelle „workshop“ samt belegter Quellenseite. */
function ingestiertAlsKopie(): { repo: string; fassung: string } {
  const repo = neuesRepo({ "raw/workshop.md": PROTOKOLL });
  const [e] = brainCliJson<Eintrag[]>(repo, "fassungen");
  schreibe(repo, { "content/quellen/workshop.md": quellenseite(e.fassung!) });
  assert.equal(brainCli(repo, "aufbereiten").code, 0);
  return { repo, fassung: e.fassung! };
}

test("--extern: Kopie in raw/ mit gleicher Prüfsumme wie eine externe Datei → zugeordnet; Fassung, Kennung und Belege bleiben", () => {
  const { repo, fassung } = ingestiertAlsKopie();
  const ordner = externerOrdner({ "Unterordner/Protokoll (final).md": PROTOKOLL, "anderes.md": "anders\n" });
  schreibe(repo, { ".local/externe-quellen.txt": `ablage ${ordner}\n` });

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");

  const zugeordnet = ergebnis.find((e) => e.status === "zugeordnet")!;
  assert.equal(zugeordnet.quelle, "workshop");
  assert.match(zugeordnet.pfad, /^extern:ablage\/[0-9a-f]{12}$/);
  assert.equal(zugeordnet.vorher, "raw/workshop.md");
  assert.equal(zugeordnet.fassung, fassung);
  assert.equal(zugeordnet.original, join(ordner, "Unterordner/Protokoll (final).md"));
  // Die lose Datei ist schon beim Erfassen entfallen (#386), die Fassung bleibt; es gibt nichts mehr zu entfernen.
  assert.equal(zugeordnet.entfernt, undefined);
  assert.equal(gibtEs(repo, "raw/workshop.md"), false);
  assert.equal(lies(repo, fassung), PROTOKOLL);

  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as Register;
  const workshop = register.quellen.find((q) => q.id === "workshop")!;
  assert.equal(workshop.pfad, zugeordnet.pfad);
  assert.deepEqual(
    workshop.fassungen.map((f) => f.datei),
    [fassung],
  );
  assert.doesNotMatch(lies(repo, "raw/quellenregister.json"), /Protokoll|Unterordner|Ablage|wiki-herkunft/);

  // Belege bleiben gültig, und der nächste Lauf sieht die Quelle als unverändert.
  assert.deepEqual(brainCliJson(repo, "pruefen"), []);
  const zweiter = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");
  assert.deepEqual(
    zweiter.filter((e) => e.quelle === "workshop").map((e) => e.status),
    ["unverändert"],
  );
});

test("hinweise: Quelle nur als Kopie in raw/ → Hinweis herkunft-unbekannt; nach der Zuordnung keiner", () => {
  const { repo } = ingestiertAlsKopie();

  const herkunft = () => brainCliJson<Hinweis[]>(repo, "hinweise").filter((h) => h.regel === "herkunft-unbekannt");
  const vorher = herkunft();

  assert.deepEqual(
    vorher.map((h) => [h.regel, h.datei]),
    [["herkunft-unbekannt", "raw/workshop.md"]],
  );
  assert.match(vorher[0].meldung, /workshop/);
  assert.match(vorher[0].meldung, /--extern/);

  const ordner = externerOrdner({ "Protokoll.md": PROTOKOLL });
  schreibe(repo, { ".local/externe-quellen.txt": `ablage ${ordner}\n` });
  brainCliJson(repo, "fassungen", "--extern");

  assert.deepEqual(herkunft(), []);
});

test("--extern --nur-zuordnen: nur Zuordnungen, keine neuen Quellen aus dem externen Ordner", () => {
  const { repo } = ingestiertAlsKopie();
  const ordner = externerOrdner({ "Protokoll.md": PROTOKOLL, "neu.md": "neu\n" });
  schreibe(repo, { ".local/externe-quellen.txt": `ablage ${ordner}\n` });

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern", "--nur-zuordnen");

  assert.deepEqual(
    ergebnis.map((e) => [e.status, e.quelle]),
    [["zugeordnet", "workshop"]],
  );
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as Register;
  assert.deepEqual(
    register.quellen.map((q) => q.id),
    ["workshop"],
  );
  assert.equal(gibtEs(repo, "raw/fassungen/ablage"), false);
});

test("--extern: lose Kopie in raw/ mit nicht erfasstem Stand → kopie-abweichend, keine Zuordnung und keine zweite Quelle", () => {
  const { repo, fassung } = ingestiertAlsKopie();
  schreibe(repo, { "raw/workshop.md": "von Hand geändert\n" });
  const ordner = externerOrdner({ "Protokoll.md": PROTOKOLL });
  schreibe(repo, { ".local/externe-quellen.txt": `ablage ${ordner}\n` });

  const ergebnis = brainCliJson<(Eintrag & { meldung?: string })[]>(repo, "fassungen", "--extern");

  assert.deepEqual(
    ergebnis.map((e) => [e.status, e.quelle, e.vorher]),
    [["kopie-abweichend", "workshop", "raw/workshop.md"]],
  );
  assert.match(ergebnis[0].meldung!, /raw\/workshop\.md/);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as Register;
  assert.deepEqual(
    register.quellen.map((q) => [q.id, q.pfad, q.fassungen.map((f) => f.datei)]),
    [["workshop", "raw/workshop.md", [fassung]]],
  );
  assert.equal(lies(repo, "raw/workshop.md"), "von Hand geändert\n");

  // Ist die Kopie überholt und entfernt, klappt die Zuordnung.
  rmSync(join(repo, "raw/workshop.md"));
  const danach = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");
  assert.deepEqual(
    danach.map((e) => [e.status, e.quelle]),
    [["zugeordnet", "workshop"]],
  );
});

test("--extern: gleiches Original in zwei eingetragenen Ordnern → die Reihenfolge der Einträge entscheidet", () => {
  const { repo } = ingestiertAlsKopie();
  const zweiter = externerOrdner({ "Protokoll.md": PROTOKOLL });
  const erster = externerOrdner({ "Protokoll.md": PROTOKOLL });
  schreibe(repo, { ".local/externe-quellen.txt": `zweitablage ${zweiter}\nablage ${erster}\n` });

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");

  assert.deepEqual(
    ergebnis.map((e) => [e.status, e.pfad.split("/")[0]]),
    [
      ["zugeordnet", "extern:zweitablage"],
      ["doppelt", "extern:ablage"],
    ],
  );
});

test("--nur-zuordnen ohne --extern → Abbruch", () => {
  const repo = neuesRepo();

  const r = brainCli(repo, "fassungen", "--nur-zuordnen");

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /--extern/);
});

test("--extern: externe Datei gleich einer älteren Fassung → doppelt, keine neue Quelle; zugeordnet wird nur der neueste Stand", () => {
  const repo = neuesRepo({ "raw/workshop.md": "Stand 1\n" });
  brainCliJson(repo, "fassungen");
  schreibe(repo, { "raw/workshop.md": "Stand 2\n" });
  brainCliJson(repo, "fassungen");
  const ordner = externerOrdner({ "a alt.md": "Stand 1\n", "b neu.md": "Stand 2\n" });
  schreibe(repo, { ".local/externe-quellen.txt": `ablage ${ordner}\n` });

  const ergebnis = brainCliJson<Eintrag[]>(repo, "fassungen", "--extern");

  assert.deepEqual(
    ergebnis.map((e) => [e.status, e.quelle]),
    [
      ["doppelt", "workshop"],
      ["zugeordnet", "workshop"],
    ],
  );
  const register = JSON.parse(lies(repo, "raw/quellenregister.json")) as Register;
  assert.deepEqual(
    register.quellen.map((q) => [q.id, q.fassungen.length]),
    [["workshop", 2]],
  );
});
