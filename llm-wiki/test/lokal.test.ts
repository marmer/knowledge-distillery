// Gemeinsame lokale Host-/Origin-Liste (ADR 0009) für Zugriffsschutz, Brain-Proxy und frame-ancestors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lokaleAdressen } from "../src/dienst/lokal.ts";

test("lokale Adressen: nur localhost, 127.0.0.1 und [::1] mit dem Port", () => {
  const a = lokaleAdressen(39005);
  assert.deepEqual([...a.hosts].sort(), ["127.0.0.1:39005", "[::1]:39005", "localhost:39005"]);
  assert.deepEqual([...a.origins].sort(), ["http://127.0.0.1:39005", "http://[::1]:39005", "http://localhost:39005"]);
});

test("lokale Adressen: die frame-ancestors-Quellen sind genau die Origins", () => {
  const a = lokaleAdressen(39000);
  assert.deepEqual(a.rahmenQuellen.split(" ").sort(), [...a.origins].sort());
  assert.ok(!a.rahmenQuellen.includes("39001"), "kein anderer Port");
});
