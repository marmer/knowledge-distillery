// Dünne Hülle des Portal-Dienstes: bindet den Handler an einen HTTP-Server (Node); die Brain-Ports hält der
// Brain-Proxy (proxy.ts). Keine eigene Logik; getestet wird der Handler ohne Socket, die Fehlerhülle am Socket.
import { createServer, type Server } from "node:http";
import type { Anfrage, Antwort } from "./handler.ts";

export function httpServer(behandle: (a: Anfrage) => Antwort): Server {
  return createServer((req, res) => {
    const kopf: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.headers)) kopf[k] = Array.isArray(v) ? v.join(", ") : v;
    let antwort: Antwort;
    try {
      antwort = behandle({ methode: req.method ?? "GET", pfad: req.url ?? "/", kopf });
    } catch (fehler) {
      // Die Meldung kann Nutzeingaben (Pfad, Kopfzeilen) enthalten: Zeilenumbrüche streichen, damit niemand
      // Logzeilen fälschen kann (Log Injection).
      const meldung = String((fehler as Error).message).replace(/[\r\n]+/g, " ");
      console.error(`Portal: unerwarteter Fehler: ${meldung}`);
      antwort = { status: 500, kopf: { "content-type": "text/plain; charset=utf-8" }, text: "Interner Fehler." };
    }
    res.writeHead(antwort.status, antwort.kopf);
    if ("strom" in antwort) {
      const ab = antwort.strom((text) => res.write(text));
      res.on("close", ab);
      return;
    }
    res.end(req.method === "HEAD" ? undefined : antwort.text);
  });
}
