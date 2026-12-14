// Container-Plan des Portals (#398, ADR 0009): reine Funktion aus den Karten der Registry. Ports einzeln, Mounts
// schreibgeschützt am Brain-Repo, Kennung zeigt eine Änderung des Plans an.
import { test } from "node:test";
import assert from "node:assert/strict";
import { beispielKarte, containerPlan, type PortalEintrag } from "../src/portal.ts";

const beispiel = beispielKarte("/engine/beispiele/leitstand-sued");
const alpha: PortalEintrag = { name: "alpha", titel: "Alpha", port: 39002, wurzel: "/brains/alpha" };
const beta: PortalEintrag = { name: "beta", titel: "Beta", port: 39005, wurzel: "/brains/beta" };

test("der Plan veröffentlicht jeden Brain-Port einzeln, aufsteigend, samt Beispiel-Instanz", () => {
  const plan = containerPlan([beta, alpha, beispiel], "/engine/.brain/portal");

  assert.deepEqual(plan.ports, [
    { name: "leitstand-sued", port: 39001 },
    { name: "alpha", port: 39002 },
    { name: "beta", port: 39005 },
  ]);
  assert.equal(plan.portalPort, 39000);
});

test("der Plan hängt Brain-Repos, Beispiel-Instanz und Seitenordner ein", () => {
  const plan = containerPlan([alpha, beispiel], "/engine/.brain/portal");

  assert.deepEqual(plan.mounts, ["/brains/alpha", "/engine/.brain/portal", "/engine/beispiele/leitstand-sued"]);
});

test("Brains mit Hinweis (nicht öffenbar) bekommen weder Port noch Mount", () => {
  const plan = containerPlan([beispiel, { name: "zu-neu", hinweis: "Format 99" }], "/s");

  assert.deepEqual(plan.ports, [{ name: "leitstand-sued", port: 39001 }]);
  assert.ok(!plan.mounts.some((m) => m.includes("zu-neu")));
});

test("die Kennung bleibt bei gleichem Plan gleich, unabhängig von der Reihenfolge", () => {
  const a = containerPlan([alpha, beta, beispiel], "/s");
  const b = containerPlan([beispiel, beta, alpha], "/s");

  assert.equal(a.kennung, b.kennung);
});

test("die Kennung ändert sich bei neuem Brain und bei geändertem Port", () => {
  const basis = containerPlan([alpha, beispiel], "/s").kennung;

  assert.notEqual(containerPlan([alpha, beta, beispiel], "/s").kennung, basis);
  assert.notEqual(containerPlan([{ ...alpha, port: 39009 }, beispiel], "/s").kennung, basis);
});

test("die Umgebung nennt die Zuordnung Brain zu Port", () => {
  const plan = containerPlan([alpha, beispiel], "/s");

  assert.equal(plan.umgebung.BRAIN_PORTAL_BRAINS, "leitstand-sued=39001,alpha=39002");
});

test("der Plan hängt den Quellcode des Portal-Dienstes mit ein, wenn er genannt ist", () => {
  const plan = containerPlan([alpha, beispiel], "/s", undefined, "/engine/llm-wiki");

  assert.ok(plan.mounts.includes("/engine/llm-wiki"));
});
