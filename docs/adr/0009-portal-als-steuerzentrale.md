# Portal als Steuerzentrale: Supervisor im Container, Brain-Port in der Registry (ergänzt ADR 0007 und ADR 0008)

Dieser ADR ergänzt ADR 0007 um die Rolle des Portals und ADR 0008 um ein Feld der Registry. Beide bleiben als Verlauf stehen. Das Portal war dort eine reine Liste mit Links; jetzt steuert es die Oberflächen der Brains. Begriffe: Portal, Registry, Supervisor, Oberflächen-Zustand und Brain-Port stehen im Glossar.

## Kontext

Das Portal zeigt je Brain einen Link und den Befehl, mit dem man dessen Wiki-Oberfläche von Hand startet. Die Links stammen aus der Konfiguration, nicht aus dem, was läuft; weicht ein Start auf einen anderen Port aus, ist der Link falsch. Jedes Brain braucht ein eigenes Terminal, ein Absturz zeigt sich nur als Verbindungsfehler im Browser, und der Port eines Brains ist nicht stabil, sodass Lesezeichen nicht halten. Gesucht ist ein Portal, das Oberflächen startet, stoppt und beobachtet, die Ursache eines Absturzes zeigt und stabile Ports vergibt. Auf dem Host soll weiterhin nur Docker nötig sein, und die Isolation der Brains (schreibgeschützte Einhängung, Gruppenregel der Registry) soll bleiben.

## Entscheidung

1. **Das Portal steuert, schreibt aber keine Wiki-Inhalte.** Es startet, stoppt und öffnet die Oberflächen der Brains und zeigt ihren Oberflächen-Zustand (gestoppt, startet, läuft, abgestürzt mit Ursache). Brain-Repos bleiben schreibgeschützt eingehängt. Das Portal ist nur über 127.0.0.1 erreichbar; ändernde Aufrufe sind gegen fremde Webseiten abgesichert.
2. **Ein Container, ein Supervisor, kein Docker-Socket.** Das Portal läuft als ein Container. Der Supervisor darin startet, stoppt und beobachtet die Oberflächen-Prozesse der Brains selbst und ist die einzige Quelle des Oberflächen-Zustands. Brains laufen unabhängig vom Portal weiter, wenn dieses endet.
3. **Brain-Port in der Registry.** Jeder Eintrag der Registry führt einen Brain-Port, vergeben beim Einrichten und danach nicht mehr geändert. Das ist eine additive Änderung innerhalb von Version 1 (ADR 0008), keine neue Versionsnummer. Ein Konflikt führt zu einer Meldung, nie zu stillem Ausweichen; ein anderer Port wird bewusst zugewiesen.
4. **Proxy mit Fehlerseite.** Das Portal hält die veröffentlichten Brain-Ports und reicht die Anfragen an die laufende Oberfläche durch. Ist das Brain gestoppt, startet ein Seitenaufruf es und zeigt ein Wartebild; ist es abgestürzt, zeigt das Portal die Ursache und das Log statt einer Browser-Fehlerseite.

## Erwogene Alternativen

- **Docker-Socket im Portal-Container:** verworfen. Der Zugriff auf den Socket ist faktisch Root-Zugriff auf dem Host, das widerspricht der Isolation der Brains.
- **Host-Helfer mit Unix-Socket:** verworfen. Er braucht zusätzliche Laufzeit auf dem Host und eine zweite Sprache neben TypeScript, der Host soll aber nur Docker brauchen.
- **Docker-in-Docker:** verworfen. Es braucht `--privileged`, hat einen eigenen Image-Cache und bringt keine Sicherheitsverbesserung gegenüber dem Socket.
- **Ein Container je Brain mit eigenem Agenten:** verworfen als Regelfall. Mehr Isolation, aber mehr Bewegliches, und kein echter Gewinn über die vorhandenen schreibgeschützten Einhängungen und die Gruppenregel. Er bleibt der Rückfall (siehe Folgen).

## Folgen

- Mounts und veröffentlichte Ports stehen beim Containerstart fest. Ein neues Brain oder ein neuer Port erscheint erst, wenn der Container neu erzeugt wird; der Start auf dem Host vergleicht dazu den berechneten Plan mit dem laufenden Container und erzeugt ihn bei Abweichung neu.
- Alle Brains teilen sich eine Laufzeit und einen Container. Das Portal veröffentlicht genau die vergebenen Ports einzeln, keinen Bereich.
- Ob ein Port von einem fremden Programm belegt ist, kann nur der Host prüfen. Die reine Vergabe in der Registry kennt nur die anderen Registry-Brains.
- Bestandsbrains bekommen ihren Port einmalig von Hand, ohne Migrationscode.
- **Rückfall, falls die Spikes scheitern:** Tragen mehrere parallele Oberflächen-Prozesse in einem Container nicht (Spike zu Quartz-Instanzen, #394), kehrt der Plan zu einem Container je Brain zurück. Reicht der Proxy den WebSocket für Live-Reload nicht auf demselben Port durch oder lässt sich die Oberfläche nicht einbetten (Spike #395), bekommt jedes Brain einen zweiten stabilen Port in der Registry, und die Einbettung weicht auf „im eigenen Tab öffnen“ aus.

## Umsetzung: Lebensdauer der Brains (#399)

Die Brains sind Kindprozesse des Supervisors im Portal-Container, nicht des Terminals und nicht des Hosts. „Strg+C beendet nur das Portal, die Brains laufen weiter“ heißt deshalb: Der Container läuft losgelöst (`docker run -d`), `./startBrainUI.sh` liest nur das Log mit (`docker logs -f`), und Strg+C beendet dieses Mitlesen. Portal und Brains laufen weiter und werden beim nächsten `./startBrainUI.sh` als laufend erkannt (gleicher Plan: nichts tun). Beendet wird der ganze Container mit `docker stop brain-portal`; dabei stoppt das Portal alle Brains (SIGTERM). Das Portal-Programm allein lässt sich nicht neu starten, ohne die Brains mitzunehmen; ein Portal, das nur sich selbst beendet, bräuchte einen eigenen Prozess unter dem Container-Init oder getrennte Container und ist hier bewusst nicht gebaut.

## Umsetzung: Brain-Proxy und Rahmen (#401)

Ein Port je Brain trägt (Spike #395): Der Proxy (`llm-wiki/src/dienst/proxy.ts`) hält den Brain-Port, reicht HTTP an die interne Quartz-Instanz durch und tunnelt Upgrade-Anfragen roh zur internen WS-Instanz; `wsPort = port + 1000` entfällt. `/static/resource-after-*.js` wird umgeschrieben (WebSocket-Host auf `location.host`; upstream ohne Kompression, `Content-Length` neu, HEAD liefert die neue Länge). Host (jede Anfrage) und Origin (WebSocket) werden gegen den Brain-Port geprüft.

Nur ein echter Seitenaufruf (GET, `Accept: text/html`, `Sec-Fetch-Dest` document oder iframe, kein Prefetch) startet ein gestopptes Brain; Bilder, Skripte, Prefetch und Fetch-Aufrufe liefern 503 als Text. Wartebild und Fehlerseite des Proxys tragen kein Steuerungs-Token (der Brain-Port ist ein anderes Origin als das Portal) und fragen den Zustand unter `/.brain-portal/zustand` selbst ab, weil der Live-Reload-Client von Quartz nie neu verbindet; bei „gestoppt“ laden sie nie neu, denn ein Neuladen wäre ein Seitenaufruf und startete das Brain wieder. Die Shell zeigt das Wiki in einem iframe (`sandbox="allow-scripts allow-same-origin allow-popups"`, Origin des Brain-Ports, ohne Zugriff auf das Portal-Dokument und damit auf das Token); „im eigenen Tab öffnen“ bleibt als Rückfall.

## Umsetzung: Dauerbetrieb und Autostart (#403)

**`--dauerhaft`.** `./startBrainUI.sh --dauerhaft` startet den Portal-Container mit `--restart unless-stopped`; Docker fährt ihn beim Systemstart selbst wieder hoch, ein eigener Systemdienst entfällt. Docker erlaubt `--rm` nicht zusammen mit einer Neustartregel, deshalb fehlt `--rm` im Dauerbetrieb; der nächste Start räumt den gestoppten Container über die vorhandene Plan-Prüfung weg. Die Neustartregel gehört zur Plan-Kennung (Label `brain.plan` mit Suffix `-dauerhaft`): Wer von oder zu `--dauerhaft` wechselt, bekommt einen neu erzeugten Container; ohne Flag gibt es keine Neustartregel.

**`autostart` in der Registry.** Optionales Feld je Eintrag (`true`), additiv innerhalb von Version 1 (ADR 0008): fehlt es, gilt „nicht automatisch“; „aus“ löscht das Feld. Unbekannte Felder und Einträge bleiben beim Schreiben erhalten, Leser schreiben nie. Beim Start liest das Portal die Registry selbst (nicht eine beim Start des Containers erzeugte Kopie) und startet die Brains mit `autostart`; alle übrigen starten beim Öffnen. Die Registry als Quelle statt `dienst.json` hat den Grund, dass ein im Portal gesetzter Schalter auch nach einem Neustart des Containers durch Docker gilt, ohne dass `./startBrainUI.sh` zwischendurch die Konfiguration neu schreibt.

**Schalter im Portal: Registry-Ordner schreibbar.** Der Schalter (Ansicht Einstellungen eines Brains) setzt und löscht `autostart` in der Registry; dafür muss der Portal-Container sie schreiben können. Entscheidung: Der **Ordner** der Registry (Standard `~/.config/brain-engine/`) wird zusätzlich schreibbar eingehängt, `BRAIN_REGISTRY` zeigt auf die Datei darin. Alle Brain-Repos und die Engine bleiben `:ro`. Es wird der Ordner statt der Datei gemountet, weil ein atomares Ersetzen (temporäre Datei, umbenennen, wie `./brain anlegen` und `./brain port` es tun) auf einer eingehängten Datei nicht geht und eine eingehängte Datei nach einem Ersetzen von außen veraltet. Der Dienst läuft im Container als root; `schreibeAtomar` übernimmt deshalb Besitzer und Rechte der vorhandenen Datei, damit sie dem Nutzer bleibt.

Sicherheitsabwägung: Das Portal kann damit in einem eigenen, nur der Engine gehörenden Ordner schreiben (wie die Befehle `anlegen`, `einrichten`, `port`, die diesen Ordner schon schreibbar einhängen). Die einzige schreibende Stelle ist `setzeAutostart`: Sie setzt oder löscht ausschließlich `autostart` eines bereits registrierten Brains. Der Aufruf liegt hinter Host-, Origin- und Token-Prüfung (siehe oben), ist nur über 127.0.0.1 erreichbar und von fremden Webseiten nicht auslösbar; ein Fehler im Dienst, der darüber hinaus schreibt, könnte aber die Registry (also Wurzeln und Ports anderer Brains) verändern. Wiki-Inhalte sind davon nicht betroffen, sie bleiben schreibgeschützt. Verworfen: die Registry von außen per `docker exec`/Host-Helfer schreiben (zweite Schreibstelle, mehr Laufzeit auf dem Host) und ein getrenntes Autostart-Dokument neben der Registry (verletzt „ein Feld je Eintrag“ und die einheitliche Quelle).

**`./startBrainUI.sh stop [name]`.** Stoppt ein Brain oder alle laufenden Brains, ohne das Portal zu beenden. Der Befehl holt vom laufenden Portal (Port aus dem Label des Containers) die Seite mit dem Token und ruft die ändernde API (`/api/brains/<name>/stop`, `/api/stop-alle`) auf, also dieselbe geschützte Stelle wie der Knopf im Portal; kein Docker-Socket, kein zweiter Weg. Läuft das Portal nicht, meldet der Befehl das und tut nichts. Das Portal samt aller Brains beendet weiterhin `docker stop brain-portal`.

