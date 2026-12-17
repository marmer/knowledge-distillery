// Zuordnung einer Quelle, die nur als lose Kopie in raw/ erfasst ist, zu ihrem Original (#306), direkt gegen ordneZu.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ordneZu } from "../src/quellen/zuordnung.ts";
import type { Kandidat } from "../src/quellen/kandidat.ts";
import { type Quelle, pruefsumme } from "../src/quellen/register.ts";

const INHALT = "# Termine\n\nDer Workshop fand am 12.03.2026 statt.\n";

function wurzelMit(dateien: Record<string, string>): string {
  const wurzel = mkdtempSync(join(tmpdir(), "zuordnung-"));
  for (const [pfad, inhalt] of Object.entries(dateien)) {
    mkdirSync(join(wurzel, pfad, ".."), { recursive: true });
    writeFileSync(join(wurzel, pfad), inhalt);
  }
  return wurzel;
}

function quelle(pfad: string, inhalt: string): Quelle {
  return {
    id: "workshop",
    pfad,
    fassungen: [
      { pruefsumme: pruefsumme(inhalt), datei: "raw/fassungen/workshop/x.md", erkannt: "2026-01-01T00:00:00Z" },
    ],
  };
}

const ORIGINAL: Kandidat = {
  pfad: "extern:ablage/abc123def456",
  idBasis: "workshop",
  quelldatei: "/tmp/ablage/protokoll.md",
};

test("ordneZu sollte eine lose Kopie mit bekanntem Inhalt entfernen und die Quelle auf das Original zeigen lassen", () => {
  const wurzel = wurzelMit({ "raw/workshop.md": INHALT });
  const q = quelle("raw/workshop.md", INHALT);

  const ergebnis = ordneZu(wurzel, q, ORIGINAL);

  assert.deepEqual(ergebnis, { vorher: "raw/workshop.md", entfernt: "raw/workshop.md" });
  assert.equal(q.pfad, ORIGINAL.pfad);
  assert.equal(existsSync(join(wurzel, "raw/workshop.md")), false);
});

test("ordneZu sollte eine lose Kopie mit abweichendem Stand unangetastet lassen und abweichend melden", () => {
  const wurzel = wurzelMit({ "raw/workshop.md": INHALT + "Neuer Absatz.\n" });
  const q = quelle("raw/workshop.md", INHALT);

  const ergebnis = ordneZu(wurzel, q, ORIGINAL);

  assert.deepEqual(ergebnis, { abweichend: "raw/workshop.md" });
  assert.equal(q.pfad, "raw/workshop.md");
  assert.equal(existsSync(join(wurzel, "raw/workshop.md")), true);
});

test("ordneZu sollte ohne lose Kopie nur den Pfad auf das Original setzen, ohne etwas zu entfernen", () => {
  const wurzel = wurzelMit({});
  const q = quelle("raw/workshop.md", INHALT);

  const ergebnis = ordneZu(wurzel, q, ORIGINAL);

  assert.deepEqual(ergebnis, { vorher: "raw/workshop.md" });
  assert.equal(q.pfad, ORIGINAL.pfad);
});
