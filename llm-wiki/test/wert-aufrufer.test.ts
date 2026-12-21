// Verhalten der Aufrufer von wertText bei Listen- und Objektwerten im Frontmatter (synthetische Fixtures).
// Listen aus Text liefern wie vor #99 (String()): „a,b“ bzw. „a“ bei einem Eintrag. Objekte und Listen mit
// Objekten liefern nicht mehr „[object Object]“, sondern den Ersatz des jeweiligen Aufrufers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesRepo, registriereFassungen } from "./hilfen.ts";
import { felder } from "../src/felder.ts";
import { suche } from "../src/befehle/suche.ts";
import { belegeAufFassungen } from "../src/wiki/belege.ts";
import { ladeRegister } from "../src/quellen/register.ts";
import { ladeSeiten } from "../src/wiki/seiten.ts";
import { textfeld, nachfolgerVon } from "../src/wiki/abloesung.ts";
import { seitentyp } from "../src/wiki/seiten.ts";
import { vertrauensstufe } from "../src/wiki/vertrauen.ts";
import { verfall } from "../src/wiki/verfall.ts";
import { fussnoten } from "../src/pruefen/regeln/fussnoten.ts";
import { verifiedForm } from "../src/pruefen/regeln/verified-form.ts";
import { verifiedVeraltet } from "../src/pruefen/regeln/verified-veraltet.ts";
import { zielStandVermerk } from "../src/pruefen/regeln/ziel-stand-vermerk.ts";
import type { Regel } from "../src/pruefen/regel.ts";

const kopf = (frontmatter: string, rumpf = "Text.") => `---\n${frontmatter}---\n\n${rumpf}\n`;

/** Befunde einer synchronen Prüfregel; die Regeln hier sind synchron. */
function befundeVon(regel: Regel, wurzel: string) {
  const ergebnis = regel.pruefe({ wurzel, seiten: ladeSeiten(wurzel) });
  if (!Array.isArray(ergebnis)) throw new Error(`Regel ${regel.name} ist nicht synchron`);
  return ergebnis;
}

function suchtreffer(wurzel: string, begriff: string): string[] {
  const original = console.log;
  const ausgabe: string[] = [];
  console.log = (s: string) => ausgabe.push(s);
  try {
    suche(wurzel, [begriff]);
  } finally {
    console.log = original;
  }
  return (JSON.parse(ausgabe.join("\n")) as { treffer: { felder: string[] }[] }).treffer.map((t) => t.felder.join(","));
}

test("suche sollte eine Titel-Liste aus Text wie vor #99 als kommagetrennten Text durchsuchen", () => {
  const repo = neuesRepo({
    "content/komponenten/liste.md": kopf(
      "type: komponente\ntitle:\n  - Rechnungsmodul\n  - Exportweg\ndescription: Etwas.\nsources: []\n",
      "Nichts Besonderes.",
    ),
    "content/index.md": "---\ntype: index\ntitle: Index\ndescription: x\n---\n\n* [Liste](/komponenten/liste.md)\n",
  });

  assert.deepEqual(suchtreffer(repo, "Exportweg"), ["titel"]);
});

test("belegeAufFassungen sollte eine id als Liste aus Text wie vor #99 übernehmen", () => {
  const repo = neuesRepo({ "raw/fassungen/quelle/datei.md": "Inhalt" });
  registriereFassungen(repo);
  const belege = belegeAufFassungen(repo, ladeRegister(repo), [
    { id: ["beleg-a"], resource: "/raw/fassungen/quelle/datei.md" },
  ]);

  assert.deepEqual(
    belege.map((b) => b.id),
    ["beleg-a"],
  );
});

test("fussnoten sollte eine Fußnote gegen eine id als Liste aus Text wie vor #99 gelten lassen", () => {
  const repo = neuesRepo({
    "content/komponenten/fuss.md": kopf(
      "type: komponente\ntitle: Fuss\ndescription: x\nsources:\n  - id:\n      - beleg-a\n    resource: /raw/fassungen/q/d.md\n",
      "Aussage.[^beleg-a]",
    ),
  });
  const befunde = befundeVon(fussnoten, repo);

  assert.deepEqual(befunde, []);
});

test("textfeld und nachfolgerVon sollten eine superseded_by-Liste aus Text wie vor #99 als Pfad geben", () => {
  const repo = neuesRepo({
    "content/komponenten/alt.md": kopf(
      "type: komponente\nstatus: deprecated\nsuperseded_by:\n  - /komponenten/neu.md\n",
    ),
  });
  const [seite] = ladeSeiten(repo);

  assert.equal(nachfolgerVon(seite), "/komponenten/neu.md");
  assert.equal(textfeld(seite, "status"), "deprecated");
});

test("seitentyp sollte einen type als Liste aus Text wie vor #99 geben", () => {
  const repo = neuesRepo({ "content/komponenten/t.md": kopf("type:\n  - komponente\ntitle: T\ndescription: x\n") });

  assert.equal(seitentyp(ladeSeiten(repo)[0]), "komponente");
});

test("verfall sollte ein Verfallsdatum als Liste aus Text wie vor #99 im Befund nennen", () => {
  assert.deepEqual(verfall({ stale_after: ["unlesbar"] }), { art: "unlesbar", wert: "unlesbar" });
});

test("verifiedForm sollte einen by-Wert als Liste aus Text wie vor #99 im Befund nennen", () => {
  const repo = neuesRepo({
    "content/komponenten/v.md": kopf(
      "type: komponente\ntitle: V\ndescription: x\nverified:\n  - by:\n      - human:ab\n    at: 2026-03-01T00:00:00Z\n",
    ),
  });
  const [befund] = befundeVon(verifiedForm, repo);

  assert.match(befund.meldung, /by „human:ab“ hat nicht die Form/);
});

test("verifiedVeraltet sollte einen by-Wert als Liste aus Text wie vor #99 im Befund nennen", () => {
  const repo = neuesRepo({
    "content/komponenten/v.md": kopf(
      "type: komponente\ntitle: V\ndescription: x\ngenerated:\n  by: test/0\n  at: 2026-03-01T00:00:00Z\nverified:\n  - by:\n      - human:ab\n    at: 2026-02-01T00:00:00Z\n",
    ),
  });
  const [befund] = befundeVon(verifiedVeraltet, repo);

  assert.match(befund.meldung, /verified von human:ab \(/);
});

test("zielStandVermerk sollte einen Vermerk als Liste aus Text wie vor #99 im Befund nennen", () => {
  const repo = neuesRepo({
    "content/quellen/q.md": kopf(`type: quelle\ntitle: Q\ndescription: x\n${felder.zielStand}:\n  - 3\n`),
  });
  const [befund] = befundeVon(zielStandVermerk, repo);

  assert.match(befund.meldung, /\(3\) ist keine ganze Zahl ab 1/);
});

test("Objekte statt Text zeigen in keinem Aufrufer mehr „[object Object]“", () => {
  const objekt = { id: "x" };
  const repo = neuesRepo({
    "content/komponenten/o.md": kopf(
      "type: komponente\ntitle: O\ndescription: x\nstatus: deprecated\nsuperseded_by:\n  schluessel: wert\nverified:\n  - by:\n      schluessel: wert\n    at: 2026-02-01T00:00:00Z\ngenerated:\n  by: test/0\n  at: 2026-03-01T00:00:00Z\nsources:\n  - id:\n      schluessel: wert\n",
    ),
  });
  const seiten = ladeSeiten(repo);
  const alle = [
    ...befundeVon(verifiedVeraltet, repo).map((b) => b.meldung),
    ...befundeVon(verifiedForm, repo).map((b) => b.meldung),
    ...befundeVon(fussnoten, repo).map((b) => b.meldung),
  ];

  assert.equal(nachfolgerVon(seiten[0]), null);
  assert.deepEqual(verfall({ stale_after: objekt }), { art: "unlesbar", wert: "" });
  assert.ok(alle.length > 0 && alle.every((m) => !m.includes("[object Object]")));
});

test("vertrauensstufe zählt einen by-Wert als Liste nicht als menschlich, weil die Form verifiedForm verletzt", () => {
  const frontmatter = {
    type: "komponente",
    generated: { by: "test/0", at: new Date("2026-03-01T00:00:00Z") },
    verified: [{ by: ["human:ab"], at: new Date("2026-03-02T00:00:00Z") }],
  };

  assert.equal(vertrauensstufe(frontmatter), "maschinell");
});
