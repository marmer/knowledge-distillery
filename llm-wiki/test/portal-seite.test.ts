// Seiten des Portals (#400): reine Funktionen, direkt getestet. Maskierung, alle vier Zustände, leere Registry,
// Hinweis statt Link außerhalb des Versionsfensters, Wartebild und Fehlerseite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { type Karte, fehlerseite, portalSeite, proxySeite, wartebild } from "../src/dienst/seite.ts";
import type { Oberflaechenzustand, ZustandsEintrag } from "../src/laufzeit/supervisor.ts";

const eintrag = (name: string, zustand: Oberflaechenzustand, ursache?: string): ZustandsEintrag => ({
  name,
  zustand,
  seit: 0,
  ...(ursache === undefined ? {} : { ursache }),
});
const alpha = { name: "alpha", titel: "Alpha", port: 39002 };

/** Inhalte aller <script>-Blöcke, ohne Regex (Testhilfe; die Blöcke stehen in der Seite selbst, nie in Eingaben). */
function skriptBloecke(html: string): string[] {
  return html
    .split("<script>")
    .slice(1)
    .map((rest) => rest.slice(0, Math.max(0, rest.indexOf("</script>"))));
}

/** Die Seite ohne <script>-Blöcke, ohne Regex (Testhilfe). */
function ohneSkriptBloecke(html: string): string {
  return html
    .split("<script>")
    .map((teil, i) => (i === 0 ? teil : teil.slice(teil.indexOf("</script>") + "</script>".length)))
    .join("");
}

test("jedes Brain erscheint in der Seitenleiste mit seinem Zustand; alle vier Zustände sind erkennbar", () => {
  const zustaende: Oberflaechenzustand[] = ["gestoppt", "startet", "laeuft", "abgestuerzt"];
  const karten: Karte[] = zustaende.map((z, i) => ({ name: `b-${z}`, titel: `T ${z}`, port: 39002 + i }));
  const html = portalSeite(
    karten,
    zustaende.map((z) => eintrag(`b-${z}`, z, z === "abgestuerzt" ? "Front-Matter ungültig" : undefined)),
    "t",
  );

  for (const z of zustaende) {
    assert.match(html, new RegExp(`class="eintrag"[^>]*data-name="b-${z}"[^>]*data-zustand="${z}"`));
    assert.match(html, new RegExp(`<section class="brain" data-name="b-${z}"[^>]*data-zustand="${z}"`));
  }
  assert.match(html, /Front-Matter ungültig/);
});

test("ohne Zustandseintrag gilt ein Brain als gestoppt", () => {
  assert.match(portalSeite([alpha], [], "t"), /<section class="brain"[^>]*data-zustand="gestoppt"/);
});

test("Titel, Name, Ursache, Hinweis, Token und Logzeilen werden maskiert", () => {
  const boese = '<img src=x onerror="a()">';
  const html = portalSeite(
    [
      { name: "x", titel: boese, port: 39002 },
      { name: "alt", hinweis: boese },
    ],
    [eintrag("x", "abgestuerzt", boese)],
    boese,
    { x: [boese] },
  );

  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=&quot;a\(\)&quot;&gt;/);
  assert.doesNotMatch(ohneSkriptBloecke(html), /onerror="a\(\)"/);
});

test("Brains außerhalb des Versionsfensters erscheinen mit Hinweis statt Link und ohne Fläche", () => {
  const html = portalSeite([alpha, { name: "alt", hinweis: "Format 99 <neu>" }], [], "t");

  assert.match(html, /data-hinweis="alt"[^>]*>.*Nicht geöffnet: Format 99 &lt;neu&gt;/s);
  assert.doesNotMatch(html, /data-name="alt"/);
});

test("das Wartebild zeigt Log und Abbrechen, die Fehlerseite Ursache, Log und Neustart", () => {
  const warte = wartebild(alpha, ["Quartz baut", "<b>"]);
  const fehler = fehlerseite(alpha, "Ungültig in <Datei>", ["Zeile 1"]);

  assert.match(warte, /startet/);
  assert.match(warte, /Quartz baut\n&lt;b&gt;/);
  assert.match(warte, /data-aktion="stop"[^>]*>Abbrechen/);
  assert.doesNotMatch(wartebild(alpha, [], false), /data-aktion/);
  assert.doesNotMatch(fehlerseite(alpha, "x", [], false), /data-aktion/);
  assert.match(fehler, /Ungültig in &lt;Datei&gt;/);
  assert.match(fehler, /Zeile 1/);
  assert.match(fehler, /data-aktion="start"[^>]*>Neustart/);
  assert.match(fehlerseite(alpha, undefined, []), /Ursache unbekannt/);
});

test("das Wiki erscheint im Rahmen mit sandbox und dem Brain-Port als Origin; der Knopf für den eigenen Tab bleibt", () => {
  const html = portalSeite([alpha], [eintrag("alpha", "laeuft")], "geheim");

  assert.match(
    html,
    /<iframe class="wiki"[^>]*data-port="39002"[^>]*sandbox="allow-scripts allow-same-origin allow-popups"/,
  );
  assert.match(html, /href="http:\/\/localhost:39002\/" target="_blank" rel="noopener"[^>]*>.*im eigenen Tab öffnen/s);
  // der Rahmen lädt erst nach Auswahl (ein Aufruf des Brain-Ports kann das Brain starten) und nie mit dem Token
  assert.match(html, /<iframe[^>]*src="about:blank"/);
  assert.doesNotMatch(html.match(/<iframe[^>]*>/)?.[0] ?? "", /geheim|allow-top-navigation/);
  assert.match(html, /location\.hostname \+ ":" \+ r\.dataset\.port/);
});

test("je Brain gibt es Wiki und Zustand und Log; Chat und Einstellungen sind leere Plätze", () => {
  const html = portalSeite([alpha], [], "t");

  assert.match(html, /data-ansicht="wiki"[^>]*>.*<span>Wiki<\/span>/s);
  assert.match(html, /data-ansicht="log"[^>]*>.*<span>Zustand und Log<\/span>/s);
  assert.match(html, /Chat: noch ohne Funktion/);
  assert.match(html, /Einstellungen: noch ohne Funktion/);
});

test("leere Registry: nur die Beispiel-Instanz oder gar nichts zeigt den Hinweis zum Einrichten", () => {
  const beispiel: Karte = { name: "leitstand-sued", titel: "Beispiel", port: 39001 };

  for (const karten of [[], [beispiel]]) {
    const html = portalSeite(karten, [], "t");
    assert.match(html, /noch kein Brain/i);
    assert.match(html, /\.\/brain anlegen/);
  }
  const mitBeispiel = portalSeite([beispiel], [], "t");
  assert.match(mitBeispiel, /data-name="leitstand-sued"/);
  assert.doesNotMatch(portalSeite([beispiel, alpha], [], "t"), /noch kein Brain/i);
});

test("die Seite trägt das Token und nutzt Zustandsstrom und Token-Kopf für ändernde Aufrufe", () => {
  const html = portalSeite([alpha], [], "tok");

  assert.match(html, /<meta name="brain-token" content="tok">/);
  assert.match(html, /new EventSource\("\/api\/ereignisse"\)/);
  assert.match(html, /"portal-token": token/);
});

test("die Skripte der Portalseite und der Proxy-Seite sind gültiges JavaScript", () => {
  const seiten = [portalSeite([alpha], [], "t"), proxySeite(alpha, "startet", wartebild(alpha, ["a"], false), 39000)];
  for (const html of seiten) {
    const skripte = skriptBloecke(html);
    assert.ok(skripte.length > 0, "mindestens ein Script-Block erwartet");
    for (const skript of skripte) {
      assert.ok(skript.trim().length > 0);
      assert.doesNotThrow(() => new Function(skript));
    }
  }
});
