# Nutzungsszenarien

Alle Szenarien laufen im Engine-Repo gegen eine Kopie der Beispiel-Instanz (siehe `ANLEITUNG.md`):

```
BRAIN_WURZEL=/tmp/leitstand-sued ./brain <befehl>
```

## Szenario 1: Eine neue Quelle aufnehmen

Ziel: Eine neue Quelle landet als Quellenseite und Fachseiten im Wiki.

1. Datei nach `raw/` legen, `./brain fassungen` zeigt sie als `neu`.
2. Der Skill `brain-ingest` (`./brain skill brain-ingest`) führt durch Auszug, Seiten schreiben, Belege setzen.
3. `./brain aufbereiten`, dann `./brain pruefen` bis `[]`.
4. `./brain protokoll "<Zeile>"` hält den Ingest fest; `content/log.md` entsteht daraus.

Beobachten: `quellenregister.json` kennt die Quelle, `content/quellen/<kennung>.md` verlinkt die Fachseiten, die sie belegt.

## Szenario 2: Eine Quelle ändert sich

Ziel: Erkennen, welche Seiten eine neue Fassung betrifft.

1. Neue Fassung der Datei `raw/betriebshandbuch.md` ablegen; `./brain fassungen` meldet `geändert`.
2. `./brain vergleich betriebshandbuch` zeigt je Stelle `geändert`, `hinzugefügt` oder `entfernt` und die Seiten, deren Belege betroffen sind (hier etwa `personen/bereitschaftsdienst`).
3. Nur diese Seiten werden überarbeitet; die übrigen bleiben unberührt.

Beobachten: Die Instanz enthält zwei Fassungen des Betriebshandbuchs; die Seiten belegen noch die ältere.

## Szenario 3: Widersprüche und unbelegte Aussagen entscheiden

Ziel: Offene Marken im Prüfkorb abarbeiten.

1. `content/pruefkorb.md` lesen: W-1 (drei oder vier Nachbarsysteme?), U-1 (Ablösetermin), U-2 (Bearbeitungsfrist).
2. Die Kuratierenden entscheiden anhand der Quellen; der Agent passt die Seiten an und entfernt die Marke.
3. `./brain aufbereiten` aktualisiert den Prüfkorb; die Kennung wird nie wiederverwendet (`raw/markenregister.json`).

Beobachten: Eine Marke verschwindet nur, wenn sie auf ihrer Seite entfernt wird.

## Szenario 4: Fragen stellen und Qualität prüfen

Ziel: Aus dem Wiki antworten und seinen Zustand kennen.

1. `brain-query` beantwortet „Wann findet die Übergabe statt?“ aus den Seiten, mit Belegen.
2. `brain-lint` prüft inhaltlich (veraltete Aussagen, fehlende Verweise, die verwaiste Seite Archiv Nord).
3. Am Ende eines Ingests schreibt `brain-retro` eine Retro-Seite wie `content/retro/2026-12-11-betriebshandbuch-planung.md`; `./brain kennzahlen` liefert die Messwerte.
