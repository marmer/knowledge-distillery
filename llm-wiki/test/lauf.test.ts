// Fassungslauf (llm-wiki/src/quellen/lauf.ts, Ticket #208): Tests für den Ablauf direkt gegen
// die Modul-Schnittstelle fahreLauf (Konjunktiv), nicht durch den ganzen Befehl ./brain fassungen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fahreLauf, type Modus, type Offen } from "../src/quellen/lauf.ts";
import { gibtEs, lies, neuesRepo, schreibe } from "./hilfen.ts";

/** Sicht auf die Befunde der Lauf-Ergebnisse für die Asserts (alle Status-Felder optional). */
type Ansicht = {
  quelle: string;
  pfad: string;
  status: string;
  fassung?: string;
  vorige?: string;
  wie?: string;
  vorher?: string;
  entfernt?: string;
  original?: string;
  meldung?: string;
  fehler?: string;
};

const PROTOKOLL = "# Termine\n\nDer Workshop fand am 12.03.2026 statt.\n";

/** Modus mit Defaults, wie der Befehl ihn ohne Optionen aufbaut. */
function modus(teil: Partial<Modus> = {}): Modus {
  return { extern: false, auswahl: [], nurZuordnen: false, offen: false, bekannte: false, ...teil };
}

/** Externer Ordner außerhalb des Test-Repos, eingetragen in .local/externe-quellen.txt. */
function externerOrdner(repo: string, dateien: Record<string, string>, zeile?: string): string {
  const ordner = join(mkdtempSync(join(tmpdir(), "lauf-extern-")), "Ablage #1");
  mkdirSync(ordner);
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ordner, pfad)), { recursive: true });
    writeFileSync(join(ordner, pfad), inhalt);
  }
  schreibe(repo, { ".local/externe-quellen.txt": zeile ?? `ablage ${ordner}\n` });
  return ordner;
}

function alsEintraege(ergebnis: unknown[]): Ansicht[] {
  return ergebnis as Ansicht[];
}

test("lauf sollte eine neue Datei in raw/ als neu erfassen, die Fassung ablegen und die lose Datei entfernen", async () => {
  const repo = neuesRepo({ "raw/Workshop Notizen.md": "# Workshop\n\nInhalt.\n" });

  const ergebnis = alsEintraege(await fahreLauf(repo, modus()));

  assert.equal(ergebnis.length, 1);
  const [e] = ergebnis;
  assert.equal(e.status, "neu");
  assert.equal(e.pfad, "raw/Workshop Notizen.md");
  assert.equal(e.quelle, "workshop-notizen");
  assert.match(e.fassung!, /^raw\/fassungen\/workshop-notizen\/[0-9a-f]{12}\.md$/);
  assert.equal(lies(repo, e.fassung!), "# Workshop\n\nInhalt.\n");
  assert.equal(gibtEs(repo, "raw/Workshop Notizen.md"), false);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen[0].id, "workshop-notizen");
  assert.equal(register.quellen[0].fassungen.length, 1);
});

test("lauf sollte eine unveränderte Quelle als unverändert melden, ohne eine weitere Fassung anzulegen", async () => {
  const repo = neuesRepo({ "raw/notiz.txt": "Text\n" });
  const [erste] = alsEintraege(await fahreLauf(repo, modus()));

  const [zweite] = alsEintraege(await fahreLauf(repo, modus()));

  assert.equal(zweite.status, "unverändert");
  assert.equal(zweite.fassung, erste.fassung);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen[0].fassungen.length, 1);
});

test("lauf sollte eine geänderte Quelle als geändert melden und die vorige Fassung erhalten", async () => {
  const repo = neuesRepo({ "raw/notiz.md": "alt\n" });
  const [erste] = alsEintraege(await fahreLauf(repo, modus()));
  schreibe(repo, { "raw/notiz.md": "neu\n" });

  const [zweite] = alsEintraege(await fahreLauf(repo, modus()));

  assert.equal(zweite.status, "geändert");
  assert.equal(zweite.vorige, erste.fassung);
  assert.notEqual(zweite.fassung, erste.fassung);
  assert.equal(lies(repo, erste.fassung!), "alt\n");
  assert.equal(lies(repo, zweite.fassung!), "neu\n");
});

test("lauf sollte eine Datei mit schon erfasstem Inhalt als doppelt melden, ohne eine neue Quelle anzulegen", async () => {
  const repo = neuesRepo({ "raw/protokoll.md": "# Protokoll\n" });
  const [erste] = alsEintraege(await fahreLauf(repo, modus()));
  schreibe(repo, { "raw/protokoll-kopie.md": "# Protokoll\n" });

  const ergebnis = alsEintraege(await fahreLauf(repo, modus()));

  const kopie = ergebnis.find((e) => e.pfad === "raw/protokoll-kopie.md")!;
  assert.equal(kopie.status, "doppelt");
  assert.equal(kopie.wie, "protokoll");
  assert.equal(kopie.fassung, erste.fassung);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.deepEqual(
    register.quellen.map((q: { id: string }) => q.id),
    ["protokoll"],
  );
});

test("lauf sollte mit extern eine Kopie in raw/ ihrem Original zuordnen und die lose Kopie entfernen", async () => {
  const repo = neuesRepo({ "raw/workshop.md": PROTOKOLL });
  const [erste] = alsEintraege(await fahreLauf(repo, modus()));
  const ordner = externerOrdner(repo, { "protokoll.md": PROTOKOLL });

  const ergebnis = alsEintraege(await fahreLauf(repo, modus({ extern: true })));

  const zugeordnet = ergebnis.find((e) => e.status === "zugeordnet")!;
  assert.equal(zugeordnet.quelle, "workshop");
  assert.match(zugeordnet.pfad, /^extern:ablage\/[0-9a-f]{12}$/);
  assert.equal(zugeordnet.vorher, "raw/workshop.md");
  assert.equal(zugeordnet.fassung, erste.fassung);
  // Die lose Datei ist schon beim Erfassen entfallen (#386); es gibt nichts mehr zu entfernen.
  assert.equal(zugeordnet.entfernt, undefined);
  assert.equal(zugeordnet.original, join(ordner, "protokoll.md"));
  assert.equal(gibtEs(repo, "raw/workshop.md"), false);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen[0].pfad, zugeordnet.pfad);
});

test("lauf sollte mit extern eine lose Kopie mit nicht erfasstem Stand als kopie-abweichend melden und liegen lassen", async () => {
  const repo = neuesRepo({ "raw/workshop.md": PROTOKOLL });
  await fahreLauf(repo, modus());
  schreibe(repo, { "raw/workshop.md": PROTOKOLL + "Neuer Absatz.\n" });
  externerOrdner(repo, { "protokoll.md": PROTOKOLL });

  const ergebnis = alsEintraege(await fahreLauf(repo, modus({ extern: true })));

  const abweichend = ergebnis.find((e) => e.status === "kopie-abweichend")!;
  assert.equal(abweichend.quelle, "workshop");
  assert.equal(abweichend.vorher, "raw/workshop.md");
  assert.match(abweichend.meldung!, /nicht erfassten Stand/);
  assert.equal(gibtEs(repo, "raw/workshop.md"), true);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen[0].pfad, "raw/workshop.md");
});

test("lauf sollte mit extern eine unlesbare Datei als unlesbar melden und die übrigen weiter prüfen", async (t) => {
  if (process.getuid?.() === 0) return t.skip("als root ist jede Datei lesbar");
  const repo = neuesRepo();
  const ordner = externerOrdner(repo, { "a gesperrt.md": "a\n", "b.md": "b\n" });
  chmodSync(join(ordner, "a gesperrt.md"), 0o000);

  const ergebnis = alsEintraege(await fahreLauf(repo, modus({ extern: true })));

  assert.deepEqual(
    ergebnis.map((e) => e.status),
    ["unlesbar", "neu"],
  );
  assert.match(ergebnis[0].fehler!, /EACCES/);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen.length, 1);
});

test("lauf sollte mit nurZuordnen bestehende Quellen zuordnen, aber nichts Neues erfassen", async () => {
  const repo = neuesRepo({ "raw/workshop.md": PROTOKOLL, "raw/lose.md": "lose\n" });
  await fahreLauf(repo, modus());
  externerOrdner(repo, { "protokoll.md": PROTOKOLL });
  schreibe(repo, { "raw/neu.md": "neu\n" });

  const ergebnis = alsEintraege(await fahreLauf(repo, modus({ extern: true, nurZuordnen: true })));

  assert.deepEqual(
    ergebnis.map((e) => e.status),
    ["zugeordnet"],
  );
  assert.equal(gibtEs(repo, "raw/neu.md"), true, "--nur-zuordnen legt nichts Neues an");
  assert.equal(gibtEs(repo, "raw/fassungen/neu"), false);
});

test("lauf sollte mit offen die noch nicht erfassten externen und losen Dateien listen, ohne etwas anzulegen", async () => {
  const repo = neuesRepo({ "raw/lose.md": "lose\n" });
  externerOrdner(repo, { "extern.md": "extern\n" });

  const offenExtern = (await fahreLauf(repo, modus({ extern: true, offen: true }))) as Offen[];
  const offenRaw = (await fahreLauf(repo, modus({ offen: true }))) as Offen[];

  assert.deepEqual(
    offenExtern.map((o) => ("ort" in o ? o.ort : o.pfad)),
    ["ablage/extern.md"],
  );
  assert.deepEqual(offenRaw, [{ pfad: "raw/lose.md" }]);
  assert.equal(gibtEs(repo, "raw/quellenregister.json"), false);
  assert.equal(gibtEs(repo, "raw/fassungen"), false);
});

test("lauf sollte mit ablage referenz bei extern keine Bytes nach raw/ schreiben, nur das Register", async () => {
  const repo = neuesRepo();
  externerOrdner(repo, { "protokoll.md": PROTOKOLL });

  const [e] = alsEintraege(await fahreLauf(repo, modus({ extern: true, ablage: "referenz" })));

  assert.equal(e.status, "neu");
  assert.equal(gibtEs(repo, e.fassung!), false, "Referenz-Fassung: keine Kopie in raw/");
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen[0].fassungen[0].ablage, "referenz");
});

test("lauf sollte mit materialisieren eine Referenz-Fassung als Kopie nach raw/ ziehen und die Ablage auf kopie setzen", async () => {
  const repo = neuesRepo();
  externerOrdner(repo, { "protokoll.md": PROTOKOLL });
  const [erfasst] = alsEintraege(await fahreLauf(repo, modus({ extern: true })));
  assert.equal(gibtEs(repo, erfasst.fassung!), false, "zuerst als Referenz erfasst");

  const [e] = alsEintraege(await fahreLauf(repo, modus({ materialisieren: erfasst.quelle })));

  assert.equal(e.status, "materialisiert");
  assert.equal(e.quelle, erfasst.quelle);
  assert.equal(e.fassung, erfasst.fassung);
  assert.equal(lies(repo, e.fassung!), PROTOKOLL);
  const register = JSON.parse(lies(repo, "raw/quellenregister.json"));
  assert.equal(register.quellen[0].fassungen[0].ablage, "kopie");
});
