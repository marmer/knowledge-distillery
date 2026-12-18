// ./brain mutation (ADR 0011, Ticket #45): Auswahl der zu mutierenden Dateien und der Lauf mit ersetzter Umgebung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Abbruch } from "../src/abbruch.ts";
import { auswahlAus, ausfuehren, mutation, startStryker, type Umgebung } from "../src/befehle/mutation.ts";
import type { Zuordnung } from "../src/mutation/zuordnung.ts";

const z: Zuordnung = {
  bereiche: ["src/wiki/zeit.ts", "src/wiki/verfall.ts"],
  zuordnung: {
    "src/wiki/zeit.ts": ["test/zeitstempel.test.ts"],
    "src/wiki/verfall.ts": ["test/verfallsdatum.test.ts"],
  },
  ausgeschlossen: {},
};
const nurDatei = (pfad: string): string => readFileSync(pfad, "utf8");
const keinLesen = (): string => {
  throw new Error("nicht erwartet");
};
const keinStart = (): number => {
  throw new Error("Stryker darf nicht starten");
};

function liste(zeilen: string[]): string {
  const pfad = join(mkdtempSync(join(tmpdir(), "mutation-befehl-")), "geaendert.txt");
  writeFileSync(pfad, zeilen.join("\n"));
  return pfad;
}

function ausgabe(): string {
  return mkdtempSync(join(tmpdir(), "mutation-ausgabe-"));
}

test("--wochen: alle aufgenommenen Quellen, mit Wochenlauf-Markierung", () => {
  assert.deepEqual(auswahlAus(["--wochen"], z, keinLesen), {
    quellen: ["src/wiki/zeit.ts", "src/wiki/verfall.ts"],
    wochen: true,
    inkrementell: false,
  });
});

test("--inkrementell wird als Schalter erkannt, auch zusammen mit Dateien", () => {
  assert.deepEqual(auswahlAus(["src/wiki/zeit.ts", "--inkrementell"], z, keinLesen), {
    quellen: ["src/wiki/zeit.ts"],
    wochen: false,
    inkrementell: true,
  });
});

test("Dateien aus der Positivliste werden genommen", () => {
  assert.deepEqual(auswahlAus(["src/wiki/verfall.ts"], z, keinLesen).quellen, ["src/wiki/verfall.ts"]);
});

test("Datei außerhalb der Positivliste bricht ab", () => {
  assert.throws(
    () => auswahlAus(["src/wiki/anders.ts"], z, keinLesen),
    (e: unknown) => e instanceof Abbruch && /Positivliste/.test(e.message),
  );
});

test("Ohne Auswahl und mit --wochen plus Dateien bricht der Aufruf ab", () => {
  assert.throws(() => auswahlAus([], z, keinLesen), Abbruch);
  assert.throws(() => auswahlAus(["--wochen", "src/wiki/zeit.ts"], z, keinLesen), Abbruch);
});

test("--aus: nur llm-wiki/-Zeilen der Positivliste zählen, andere Zeilen nicht", () => {
  const pfad = liste([
    "README.md",
    "llm-wiki/src/wiki/zeit.ts",
    "llm-wiki/src/pruefen/x.ts",
    "llm-wiki/src/wiki/verfall.ts",
  ]);
  assert.deepEqual(auswahlAus(["--aus", pfad], z, nurDatei).quellen, ["src/wiki/zeit.ts", "src/wiki/verfall.ts"]);
});

test("--aus ohne lesbare Liste oder ohne Pfad bricht ab", () => {
  assert.throws(() => auswahlAus(["--aus", "/gibt/es/nicht.txt"], z, nurDatei), Abbruch);
  assert.throws(() => auswahlAus(["--aus"], z, nurDatei), Abbruch);
});

test("ausfuehren ohne geänderte Quellen: keine Stryker-Läufe, Exit 0", () => {
  const umgebung: Umgebung = { ausgabe: ausgabe(), starten: keinStart, lesen: nurDatei };
  assert.equal(ausfuehren({ quellen: [], wochen: false, inkrementell: false }, z, umgebung), 0);
});

test("ausfuehren: schlägt Stryker fehl, endet der Befehl mit dessen Exit-Code und schreibt keine Zusammenfassung", () => {
  const dir = ausgabe();
  const umgebung: Umgebung = { ausgabe: dir, starten: () => 3, lesen: nurDatei };
  assert.equal(ausfuehren({ quellen: ["src/wiki/zeit.ts"], wochen: false, inkrementell: false }, z, umgebung), 3);
  assert.equal(existsSync(join(dir, "zusammenfassung.md")), false);
});

test("ausfuehren: nach einem Lauf steht die Zusammenfassung aus dem Bericht im Ausgabe-Ordner", () => {
  const dir = ausgabe();
  const bericht = { files: { "llm-wiki/src/wiki/zeit.ts": { mutants: [] } } };
  const umgebung: Umgebung = {
    ausgabe: dir,
    starten: () => {
      writeFileSync(join(dir, "mutation.json"), JSON.stringify(bericht));
      return 0;
    },
    lesen: nurDatei,
  };
  assert.equal(ausfuehren({ quellen: ["src/wiki/zeit.ts"], wochen: true, inkrementell: false }, z, umgebung), 0);
  assert.match(readFileSync(join(dir, "zusammenfassung.md"), "utf8"), /Tote Einträge/);
});

test("mutation: Argumente, Positivliste und Lauf greifen ineinander", () => {
  const dir = ausgabe();
  let gestartet: string[] = [];
  const umgebung: Umgebung = {
    ausgabe: dir,
    starten: (auswahl) => {
      gestartet = auswahl.quellen;
      writeFileSync(join(dir, "mutation.json"), JSON.stringify({ files: {} }));
      return 0;
    },
    lesen: nurDatei,
  };
  assert.equal(mutation("/unbenutzt", ["src/wiki/zeit.ts"], umgebung), 0);
  assert.deepEqual(gestartet, ["src/wiki/zeit.ts"]);
  assert.throws(() => mutation("/unbenutzt", ["src/nicht/da.ts"], umgebung), Abbruch);
});

test("startStryker: Aufruf mit Auswahl, --incremental und Umgebung für den Command-Runner", () => {
  const aufrufe: { args: string[]; env: NodeJS.ProcessEnv | undefined }[] = [];
  const fake = ((_befehl: string, args: readonly string[], optionen?: { env?: NodeJS.ProcessEnv }) => {
    aufrufe.push({ args: [...args], env: optionen?.env });
    return { status: 4 };
  }) as unknown as typeof import("node:child_process").spawnSync;
  assert.equal(startStryker({ quellen: ["src/wiki/zeit.ts"], wochen: false, inkrementell: true }, fake), 4);
  const [aufruf] = aufrufe;
  assert.ok(aufruf.args.includes("--incremental"));
  assert.equal(aufruf.args[aufruf.args.indexOf("--mutate") + 1], "llm-wiki/src/wiki/zeit.ts");
  assert.equal(aufruf.env?.BRAIN_MUTATION_QUELLEN, "src/wiki/zeit.ts");
});

test("startStryker im Wochenlauf: ohne --mutate, Config der Positivliste greift", () => {
  let args: string[] = [];
  const fake = ((_befehl: string, a: readonly string[]) => {
    args = [...a];
    return { status: null };
  }) as unknown as typeof import("node:child_process").spawnSync;
  assert.equal(startStryker({ quellen: ["src/wiki/zeit.ts"], wochen: true, inkrementell: false }, fake), 1);
  assert.equal(args.includes("--mutate"), false);
  assert.ok(args.includes("llm-wiki/stryker.config.mjs"));
});

test("--zusammenfassen mit Basis: Score unter der letzten Messung ist eine Warnung (Exit 0), der Wochenlauf schreibt basis.json", () => {
  const eingang = mkdtempSync(join(tmpdir(), "mutation-eingang-"));
  mkdirSync(join(eingang, "shard-1"));
  const status = [...Array<string>(20).fill("Killed"), ...Array<string>(10).fill("Survived")];
  writeFileSync(
    join(eingang, "shard-1", "mutation.json"),
    JSON.stringify({
      files: {
        "llm-wiki/src/wiki/zeit.ts": {
          mutants: status.map((s, i) => ({
            id: `${i}`,
            mutatorName: "EqualityOperator",
            replacement: "!==",
            status: s,
            location: { start: { line: i + 1, column: 1 } },
          })),
        },
      },
    }),
  );
  const basisPfad = join(eingang, "basis.json");
  writeFileSync(basisPfad, JSON.stringify({ dateien: { "src/wiki/zeit.ts": { gewertet: 30, erkannt: 24 } } }));
  const dir = ausgabe();
  const umgebung: Umgebung = { ausgabe: dir, starten: keinStart, lesen: nurDatei, basis: basisPfad };
  assert.equal(mutation("/unbenutzt", ["--zusammenfassen", eingang], umgebung), 0);
  assert.match(readFileSync(join(dir, "zusammenfassung.md"), "utf8"), /- src\/wiki\/zeit\.ts: 80,0 %/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "basis.json"), "utf8")).dateien, {
    "src/wiki/zeit.ts": { gewertet: 30, erkannt: 20 },
  });
});

test("--voll sollte nur zusammen mit --inkrementell gelten und sonst abbrechen", () => {
  assert.throws(() => auswahlAus(["--voll", "src/wiki/zeit.ts"], z, keinLesen), Abbruch);
});

test("--inkrementell --voll sollte die Auswahl als voll markieren", () => {
  const auswahl = auswahlAus(["--inkrementell", "--voll", "src/wiki/zeit.ts"], z, keinLesen);

  assert.deepEqual(auswahl, { quellen: ["src/wiki/zeit.ts"], wochen: false, inkrementell: true, voll: true });
});

test("startStryker sollte bei voll --force übergeben, damit der Zwischenstand neu entsteht", () => {
  const aufrufe: string[][] = [];
  const fake = ((_befehl: string, args: readonly string[]) => {
    aufrufe.push([...args]);
    return { status: 0 };
  }) as unknown as typeof import("node:child_process").spawnSync;

  startStryker({ quellen: ["src/wiki/zeit.ts"], wochen: false, inkrementell: true, voll: true }, fake);

  assert.ok(aufrufe[0].includes("--incremental"));
  assert.ok(aufrufe[0].includes("--force"));
});

test("ausfuehren sollte im Bericht nur die Dateien der Auswahl lassen, auch wenn der Zwischenstand mehr enthält", () => {
  const dir = ausgabe();
  const fremd = {
    mutants: [
      { id: "f", mutatorName: "X", replacement: "y", status: "Survived", location: { start: { line: 1, column: 1 } } },
    ],
  };
  const umgebung: Umgebung = {
    ausgabe: dir,
    starten: () => {
      writeFileSync(
        join(dir, "mutation.json"),
        JSON.stringify({
          files: { "llm-wiki/src/wiki/zeit.ts": { mutants: [] }, "llm-wiki/src/wiki/verfall.ts": fremd },
        }),
      );
      return 0;
    },
    lesen: nurDatei,
  };

  ausfuehren({ quellen: ["src/wiki/zeit.ts"], wochen: false, inkrementell: true }, z, umgebung);

  const bericht = JSON.parse(readFileSync(join(dir, "mutation.json"), "utf8"));
  assert.deepEqual(Object.keys(bericht.files), ["llm-wiki/src/wiki/zeit.ts"]);
});

test("--zusammenfassen --inkrementell sollte keine basis.json schreiben, die Laufzeiten gehen in die Zusammenfassung", () => {
  const eingang = mkdtempSync(join(tmpdir(), "mutation-eingang-"));
  mkdirSync(join(eingang, "shard-1"));
  writeFileSync(join(eingang, "shard-1", "mutation.json"), JSON.stringify({ files: {} }));
  writeFileSync(join(eingang, "shard-1", "laufzeit.tsv"), "src/wiki/zeit.ts\t1800\tzeitlimit\t124\n");
  const dir = ausgabe();
  const umgebung: Umgebung = { ausgabe: dir, starten: keinStart, lesen: nurDatei };

  assert.equal(mutation("/unbenutzt", ["--zusammenfassen", eingang, "--inkrementell"], umgebung), 0);

  assert.equal(existsSync(join(dir, "basis.json")), false);
  assert.match(readFileSync(join(dir, "zusammenfassung.md"), "utf8"), /Funde ohne Messung/);
});
