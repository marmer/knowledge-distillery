// Lese-Seam (Spec #195, Ticket #197): Fassungs-Bytes on-demand auflösen —
// Kopie aus raw/ oder extern über das Original in .local/externe-quellen.txt,
// per Prüfsumme verifiziert. Alle Byte-Call-Sites (Auszug, Vergleich, Transkription,
// Fassungen, Hinweise) lesen nur noch über liesFassung/istFassungErreichbar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync, crc32 } from "node:zlib";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Abbruch } from "../src/abbruch.ts";
import { istFassungErreichbar, liesFassung } from "../src/quellen/fassung.ts";
import {
  type Fassung,
  type Quelle,
  type Register,
  externerOrt,
  pruefsumme,
  speichereRegister,
} from "../src/quellen/register.ts";
import { brainCli, brainCliJson, lies, neuesRepo, schreibe } from "./hilfen.ts";

const ALT = "# Termine\n\nDer Workshop fand am 12.03.2026 statt.\n";
const NEU = "# Termine\n\nDer Workshop fand am 13.03.2026 statt.\n";

/** Externer Ordner außerhalb des Test-Repos. */
function externerOrdner(dateien: Record<string, string | Buffer>): string {
  const ordner = mkdtempSync(join(tmpdir(), "lese-seam-extern-"));
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(dirname(join(ordner, pfad)), { recursive: true });
    writeFileSync(join(ordner, pfad), inhalt);
  }
  return ordner;
}

/** Quelle mit externem Original (Ordner-Eintrag) und einer referenz-Fassung (Bytes nur extern). */
function externeQuelle(
  rel: string,
  inhalt: string,
  ablage: Fassung["ablage"] = "referenz",
): { quelle: Quelle; fassung: Fassung } {
  const summe = pruefsumme(inhalt);
  const fassung: Fassung = {
    pruefsumme: summe,
    datei: `raw/fassungen/externes/${summe.slice(0, 12)}.md`,
    erkannt: "2026-03-12T10:00:00.000Z",
    ablage,
  };
  const quelle: Quelle = {
    id: "externes",
    pfad: externerOrt("ablage", pruefsumme(rel).slice(0, 12)),
    fassungen: [fassung],
  };
  return { quelle, fassung };
}

/** Quelle mit Kopie in raw/ (ablage fehlt → kopie). */
function kopieQuelle(inhalt: string): { quelle: Quelle; fassung: Fassung; repo: string } {
  const summe = pruefsumme(inhalt);
  const fassung: Fassung = {
    pruefsumme: summe,
    datei: `raw/fassungen/buch/${summe.slice(0, 12)}.md`,
    erkannt: "2026-03-12T10:00:00.000Z",
  };
  const quelle: Quelle = { id: "buch", pfad: "raw/buch.md", fassungen: [fassung] };
  const repo = neuesRepo({ [fassung.datei]: inhalt, "raw/buch.md": inhalt });
  speichereRegister(repo, { quellen: [quelle] });
  return { quelle, fassung, repo };
}

function lade(repo: string): Register {
  return JSON.parse(lies(repo, "raw/quellenregister.json")) as Register;
}

test("Kopie: liesFassung liest die Bytes aus raw/, herkunft „kopie“", () => {
  const { quelle, fassung, repo } = kopieQuelle(ALT);

  const { inhalt, herkunft } = liesFassung(repo, lade(repo), fassung);

  assert.equal(inhalt.toString("utf8"), ALT);
  assert.equal(herkunft, "kopie");
  assert.equal(istFassungErreichbar(repo, lade(repo), fassung), true);
  assert.equal(quelle.id, "buch");
});

test("Kopie: Datei in raw/ fehlt → Abbruch, nicht erreichbar", () => {
  const { fassung, repo } = kopieQuelle(ALT);
  const register = lade(repo);
  // Kopie entfernen, Register bleibt:
  rmSync(join(repo, fassung.datei));

  assert.equal(istFassungErreichbar(repo, register, fassung), false);
  assert.throws(
    () => liesFassung(repo, register, fassung),
    (e: unknown) => e instanceof Abbruch && /buch|Fassung/.test((e as Error).message),
  );
});

test("Extern (Ordner-Eintrag): Bytes nur extern → aufgelöst und verifiziert, herkunft „extern“", () => {
  const ordner = externerOrdner({ "unter/notiz.md": ALT });
  const { quelle, fassung } = externeQuelle("unter/notiz.md", ALT);
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${ordner}\n` });
  speichereRegister(repo, { quellen: [quelle] });

  const { inhalt, herkunft } = liesFassung(repo, lade(repo), fassung);

  assert.equal(inhalt.toString("utf8"), ALT);
  assert.equal(herkunft, "extern");
  assert.equal(istFassungErreichbar(repo, lade(repo), fassung), true);
});

test("Extern (Datei-Eintrag extern:<name>): Auflösung über die eingetragene Datei", () => {
  const ordner = externerOrdner({ "notiz.md": NEU });
  const datei = join(ordner, "notiz.md");
  const summe = pruefsumme(NEU);
  const fassung: Fassung = {
    pruefsumme: summe,
    datei: `raw/fassungen/einzeln/${summe.slice(0, 12)}.md`,
    erkannt: "2026-03-12T10:00:00.000Z",
    ablage: "referenz",
  };
  const quelle: Quelle = { id: "einzeln", pfad: externerOrt("einzeln"), fassungen: [fassung] };
  const repo = neuesRepo({ ".local/externe-quellen.txt": `einzeln ${datei}\n` });
  speichereRegister(repo, { quellen: [quelle] });

  const { inhalt, herkunft } = liesFassung(repo, lade(repo), fassung);

  assert.equal(inhalt.toString("utf8"), NEU);
  assert.equal(herkunft, "extern");
});

test("Extern: Name nicht in externe-quellen.txt → Abbruch mit Hinweis herkunft-nicht-aufloesbar", () => {
  const ordner = externerOrdner({ "notiz.md": ALT });
  const { quelle, fassung } = externeQuelle("notiz.md", ALT);
  const repo = neuesRepo({}); // kein .local/externe-quellen.txt
  speichereRegister(repo, { quellen: [quelle] });
  void ordner;

  assert.equal(istFassungErreichbar(repo, lade(repo), fassung), false);
  assert.throws(
    () => liesFassung(repo, lade(repo), fassung),
    (e: unknown) =>
      e instanceof Abbruch &&
      /herkunft-nicht-aufloesbar/.test((e as Error).message) &&
      /ablage/.test((e as Error).message),
  );
});

test("Extern: Original fehlt → Abbruch mit Hinweis herkunft-nicht-aufloesbar, nicht erreichbar", () => {
  const ordner = externerOrdner({ "notiz.md": ALT });
  const { quelle, fassung } = externeQuelle("notiz.md", ALT);
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${join(ordner, "fehlt.md")}\n` });
  speichereRegister(repo, { quellen: [quelle] });

  assert.equal(istFassungErreichbar(repo, lade(repo), fassung), false);
  assert.throws(
    () => liesFassung(repo, lade(repo), fassung),
    (e: unknown) => e instanceof Abbruch && /herkunft-nicht-aufloesbar/.test((e as Error).message),
  );
});

test("Extern: Prüfsumme weicht ab → Abbruch mit Hinweis herkunft-nicht-aufloesbar, nicht erreichbar", () => {
  const ordner = externerOrdner({ "notiz.md": ALT });
  const { quelle, fassung } = externeQuelle("notiz.md", ALT);
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${ordner}\n` });
  speichereRegister(repo, { quellen: [quelle] });
  writeFileSync(join(ordner, "notiz.md"), "geändert ohne neue Fassung\n");

  assert.equal(istFassungErreichbar(repo, lade(repo), fassung), false);
  assert.throws(
    () => liesFassung(repo, lade(repo), fassung),
    (e: unknown) =>
      e instanceof Abbruch &&
      /herkunft-nicht-aufloesbar/.test((e as Error).message) &&
      /Prüfsumme/i.test((e as Error).message),
  );
});

test("Referenz ohne extern:…-Pfad (Herkunft unbekannt) → Abbruch, nicht erreichbar", () => {
  const { quelle, fassung, repo } = kopieQuelle(ALT);
  const register = lade(repo);
  register.quellen[0].fassungen[0].ablage = "referenz"; // Bytes sollen extern liegen, sind es aber nicht
  speichereRegister(repo, register);

  assert.equal(istFassungErreichbar(repo, lade(repo), fassung), false);
  assert.throws(() => liesFassung(repo, lade(repo), fassung), Abbruch);
  void quelle;
});

/** Synthetisches PNG (1×1 Pixel), wie in bild.test.ts. */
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
  ihdr.writeUInt8(8, 8);
  ihdr.writeUInt8(2, 9);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    block("IHDR", ihdr),
    block("IDAT", deflateSync(Buffer.from([0, 255, 255, 255]))),
    block("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Ende-zu-Ende: Test-Brain, dessen Quelle nur extern referenziert ist (Bytes liegen nur
 * im externen Ordner, nicht in raw/). Auszug, Vergleich und Transkription funktionieren.
 */
function externOnlyBrain(): { repo: string; ordner: string; alt: Fassung; neu: Fassung } {
  const ordner = externerOrdner({ "workshop.md": NEU, "flipchart.png": png() });
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${ordner}\n` });
  const altSumme = pruefsumme(ALT);
  const neuSumme = pruefsumme(NEU);
  const alt: Fassung = {
    pruefsumme: altSumme,
    datei: `raw/fassungen/workshop/${altSumme.slice(0, 12)}.md`,
    erkannt: "2026-03-12T10:00:00.000Z",
    ablage: "kopie", // alter Stand liegt als Kopie in raw/, damit der Vergleich beide Stände erreicht
  };
  const neu: Fassung = {
    pruefsumme: neuSumme,
    datei: `raw/fassungen/workshop/${neuSumme.slice(0, 12)}.md`,
    erkannt: "2026-03-13T10:00:00.000Z",
    ablage: "referenz",
  };
  mkdirSync(join(repo, "raw/fassungen/workshop"), { recursive: true });
  writeFileSync(join(repo, alt.datei), ALT);
  const quelle: Quelle = {
    id: "workshop",
    pfad: externerOrt("ablage", pruefsumme("workshop.md").slice(0, 12)),
    fassungen: [alt, neu],
  };
  speichereRegister(repo, { quellen: [quelle] });
  return { repo, ordner, alt, neu };
}

test("Ende-zu-Ende: Auszug der nur extern liegenden newest Fassung funktioniert", () => {
  const { repo, neu } = externOnlyBrain();

  const r = brainCli(repo, "auszug", neu.datei);

  assert.equal(r.code, 0, r.stderr);
  const auszug = lies(repo, r.stdout.trim());
  assert.ok(auszug.includes("13.03.2026"), auszug);
});

test("Ende-zu-Ende: Vergleich zwischen Kopie (alt) und nur extern liegender Fassung (neu)", () => {
  const { repo, alt, neu } = externOnlyBrain();

  const ergebnis = brainCliJson<{
    quelle: string;
    vorige: string;
    fassung: string;
    stellen: { stelle: string; status: string; hinzugefuegt: string[] }[];
  }>(repo, "vergleich", alt.datei, neu.datei);

  assert.equal(ergebnis.quelle, "workshop");
  assert.equal(ergebnis.vorige, alt.datei);
  assert.equal(ergebnis.fassung, neu.datei);
  const geaendert = ergebnis.stellen.find((s) => s.status === "geändert");
  assert.ok(geaendert, JSON.stringify(ergebnis.stellen));
  assert.deepEqual(geaendert.hinzugefuegt, ["Der Workshop fand am 13.03.2026 statt."]);
});

test("Ende-zu-Ende: Transkription einer nur extern liegenden Bild-Fassung", () => {
  const ordner = externerOrdner({ "flipchart.png": png() });
  const repo = neuesRepo({ ".local/externe-quellen.txt": `ablage ${ordner}\n` });
  const summe = pruefsumme(png());
  const fassung: Fassung = {
    pruefsumme: summe,
    datei: `raw/fassungen/flipchart/${summe.slice(0, 12)}.png`,
    erkannt: "2026-03-12T10:00:00.000Z",
    ablage: "referenz",
  };
  const quelle: Quelle = {
    id: "flipchart",
    pfad: externerOrt("ablage", pruefsumme("flipchart.png").slice(0, 12)),
    fassungen: [fassung],
  };
  speichereRegister(repo, { quellen: [quelle] });
  schreibe(repo, { "transkript.md": "Das Flipchart zeigt drei Ziele.\n" });

  const r = brainCli(repo, "transkription", fassung.datei, "transkript.md");

  assert.equal(r.code, 0, r.stderr);
  const auszug = lies(repo, r.stdout.trim());
  assert.ok(auszug.includes("Das Flipchart zeigt drei Ziele."), auszug);
});

test("Ende-zu-Ende: abweichende externe Fassung bricht Auszug mit klarem Hinweis ab (kein stilles Ergebnis)", () => {
  const { repo, ordner, neu } = externOnlyBrain();
  writeFileSync(join(ordner, "workshop.md"), "heimlich geändert\n");

  const r = brainCli(repo, "auszug", neu.datei);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /herkunft-nicht-aufloesbar/);
  assert.match(r.stderr, /Prüfsumme/i);
});

test("Ende-zu-Ende: nicht erreichbare alte externe Fassung bricht Vergleich ab", () => {
  const { repo, ordner, alt, neu } = externOnlyBrain();
  // Alten Stand ebenfalls extern referenzieren; das Original hat sich aber weiter geändert:
  const register = lade(repo);
  register.quellen[0].fassungen[0].ablage = "referenz";
  speichereRegister(repo, register);
  writeFileSync(join(ordner, "workshop.md"), NEU); // Original = neuer Stand, alte Prüfsumme weicht ab

  const r = brainCli(repo, "vergleich", alt.datei, neu.datei);

  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /herkunft-nicht-aufloesbar/);
});
