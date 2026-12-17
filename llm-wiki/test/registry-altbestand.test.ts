// Altbestand der Registry (ADR 0008): liste weist auf eine Registry am alten Ort hin, einrichten übernimmt sie.
// Der alte Ort wird über den Parameter `alt` genannt, damit der Test den Engine-Klon nicht anfasst.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { einrichten } from "../src/befehle/einrichten.ts";
import { liste } from "../src/befehle/liste.ts";
import { neuesRepo } from "./hilfen.ts";

/** Umgebung mit leerer Nutzer-Registry im Temp-Ordner (Standardort, nicht BRAIN_REGISTRY); danach zurück. */
function mitStandardRegistry(lauf: (konfig: string) => void): void {
  const konfig = mkdtempSync(join(tmpdir(), "brain-test-xdg-"));
  const vorher = {
    xdg: process.env.XDG_CONFIG_HOME,
    reg: process.env.BRAIN_REGISTRY,
    std: process.env.BRAIN_REGISTRY_STANDARD,
  };
  process.env.XDG_CONFIG_HOME = konfig;
  delete process.env.BRAIN_REGISTRY;
  delete process.env.BRAIN_REGISTRY_STANDARD;
  try {
    lauf(konfig);
  } finally {
    for (const [name, wert] of [
      ["XDG_CONFIG_HOME", vorher.xdg],
      ["BRAIN_REGISTRY", vorher.reg],
      ["BRAIN_REGISTRY_STANDARD", vorher.std],
    ] as const) {
      if (wert === undefined) delete process.env[name];
      else process.env[name] = wert;
    }
  }
}

function mitKonsole(lauf: () => void): { stdout: string[]; stderr: string[] } {
  const ausgabe = { stdout: [] as string[], stderr: [] as string[] };
  const log = console.log;
  const fehler = console.error;
  console.log = (...a: unknown[]) => ausgabe.stdout.push(a.join(" "));
  console.error = (...a: unknown[]) => ausgabe.stderr.push(a.join(" "));
  try {
    lauf();
  } finally {
    console.log = log;
    console.error = fehler;
  }
  return ausgabe;
}

function altRegistry(ordner: string, eintraege: object[]): string {
  mkdirSync(ordner, { recursive: true });
  const datei = join(ordner, "registry.json");
  writeFileSync(datei, JSON.stringify({ brains: eintraege }));
  return datei;
}

test("liste: Registry am alten Ort, aber keine am Standardort → Hinweis auf die Übernahme mit beiden Orten", () => {
  mitStandardRegistry((konfig) => {
    const alt = altRegistry(join(konfig, "alt"), [{ name: "altes-brain", wurzel: "/nirgends" }]);
    const ausgabe = mitKonsole(() => {
      assert.equal(liste(neuesRepo(), [], alt), 0);
    });
    assert.equal(ausgabe.stderr.length, 1);
    assert.match(
      ausgabe.stderr[0]!,
      new RegExp(`Hinweis: Registry am bisherigen Ort ${alt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} gefunden`),
    );
    assert.match(ausgabe.stderr[0]!, /ADR 0008/);
  });
});

test("liste: ohne Registry am alten Ort kein Hinweis", () => {
  mitStandardRegistry((konfig) => {
    const ausgabe = mitKonsole(() => {
      assert.equal(liste(neuesRepo(), [], join(konfig, "gibt-es-nicht", "registry.json")), 0);
    });
    assert.deepEqual(ausgabe.stderr, []);
  });
});

test("einrichten: Einträge aus der alten Registry werden übernommen und gemeldet", () => {
  mitStandardRegistry((konfig) => {
    const alt = altRegistry(join(konfig, "alt"), [{ name: "altes-brain", wurzel: "/nirgends" }]);
    const wurzel = neuesRepo();
    const ausgabe = mitKonsole(() => {
      assert.equal(einrichten(wurzel, ["--name", "neues-brain"], alt), 0);
    });
    assert.ok(
      ausgabe.stdout.some((z) => z.includes(`Einträge aus der bisherigen Registry ${alt} übernommen (ADR 0008).`)),
      ausgabe.stdout.join("\n"),
    );
    const neu = JSON.parse(readFileSync(join(konfig, "brain-engine", "registry.json"), "utf8")) as {
      brains: { name: string }[];
    };
    assert.deepEqual(neu.brains.map((b) => b.name).sort(), ["altes-brain", "neues-brain"]);
  });
});

test("einrichten: ohne alte Registry keine Übernahme-Meldung", () => {
  mitStandardRegistry((konfig) => {
    const wurzel = neuesRepo();
    const ausgabe = mitKonsole(() => {
      assert.equal(einrichten(wurzel, ["--name", "allein"], join(konfig, "gibt-es-nicht", "registry.json")), 0);
    });
    assert.ok(!ausgabe.stdout.some((z) => z.includes("übernommen (ADR 0008)")));
  });
});
