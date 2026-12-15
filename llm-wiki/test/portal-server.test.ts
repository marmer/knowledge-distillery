// Dünne Hülle des Portal-Dienstes (dienst/server.ts) am Socket: Negativfall — ein werfender Handler führt zu 500,
// die Fehlermeldung geht ohne Zeilenumbrüche in das Log (Schutz gegen Log Injection). Der Port vergibt das
// Betriebssystem (nie 39000–39002).
import { test } from "node:test";
import assert from "node:assert/strict";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { httpServer } from "../src/dienst/server.ts";

const lauschen = (server: Server): Promise<number> =>
  new Promise((ok) => server.listen(0, "127.0.0.1", () => ok((server.address() as AddressInfo).port)));

function frage(port: number): Promise<{ status: number; text: string }> {
  return new Promise((ok, fehl) => {
    const anfrage = request({ host: "127.0.0.1", port, path: "/" }, (antwort) => {
      const teile: Buffer[] = [];
      antwort.on("data", (stueck) => teile.push(stueck));
      antwort.on("end", () => ok({ status: antwort.statusCode ?? 0, text: Buffer.concat(teile).toString("utf8") }));
    });
    anfrage.on("error", fehl);
    anfrage.end();
  });
}

test("dienst/server sollte bei einem werfenden Handler mit 500 antworten und die Fehlermeldung ohne Zeilenumbrüche loggen", async (t) => {
  const gemeldet: string[] = [];
  t.mock.method(console, "error", (...meldung: unknown[]) => gemeldet.push(meldung.join(" ")));
  const server = httpServer(() => {
    throw new Error("kaputt\nZeile 2");
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = await lauschen(server);

  const antwort = await frage(port);

  assert.equal(antwort.status, 500);
  assert.equal(antwort.text, "Interner Fehler.");
  assert.ok(gemeldet.length >= 1, "mindestens eine Fehlermeldung");
  assert.ok(gemeldet[0].includes("Portal: unerwarteter Fehler: kaputt Zeile 2"), gemeldet[0]);
  assert.ok(
    gemeldet.every((zeile) => !/[\r\n]/.test(zeile)),
    "keine Zeilenumbrüche im Log",
  );
});
