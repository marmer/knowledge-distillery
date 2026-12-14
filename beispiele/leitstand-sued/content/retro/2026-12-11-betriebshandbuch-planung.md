---
type: retro
title: Retro 2026-12-11 Betriebshandbuch und Planung
description: Rückschau auf die Ingests von Betriebshandbuch (zwei Fassungen) und Planung (großes Tabellenblatt) im synthetischen Beispiel-Brain
sources: []
x-brain-skill: brain-retro/v7
x-brain-retro-zu: [betriebshandbuch, planung]
x-brain-messwerte:
  dauer_min: 14
  tokens: null
  quellen: 2
  seiten: 5
  belege: 7
  befunde: 2
  korrekturschleifen: 1
  marken_widerspruch: 0
  marken_unbelegt: 1
  index_max_eintraege: 5
generated:
  by: claude-code/claude-sonnet-5-5
  at: 2026-12-11T00:59:00Z
vertrauensstufe: ungeprüft
---

Ausgewertet wurden die beiden Ingests dieses Tages (erfundene Quellen). Ergebnis in einem Satz: Beide Quellen sind sauber belegt, eine Aussage zur Bearbeitungsfrist blieb unbelegt und liegt als Marke im [Prüfkorb](/pruefkorb.md).

## Messwerte

| Messwert | Wert | Herkunft |
|---|---|---|
| Dauer der Ingests | 14 min (Angabe der Kuratierenden, nicht gemessen) | mündliche Angabe |
| Tokenverbrauch | null (nicht gemeldet) | – |
| Quellen | 2 | `content/log.md` |
| Seiten | 5 neu oder ergänzt | `content/log.md` |
| Belege | 7 neue Einträge in `sources` | `./brain kennzahlen` |
| Befunde vor Korrektur | 2 (`beleg-fehlt`, `format`) | `./brain pruefen` |
| Korrekturschleifen | 1 | Ingest-Notiz |
| Marken | 0 Widersprüche, 1 unbelegt (U-2) | `raw/markenregister.json` |
| Größter Index | 5 Einträge (Grenze 100, keine Suche nötig) | `./brain kennzahlen` |

## Auffälligkeiten

### Qualität

- Die Aussage „vier Stunden Bearbeitungsfrist“ hatte keine Stelle in den Quellen und wurde als Marke U-2 auf der Seite [Störungsmeldung](/prozesse/stoerungsmeldung.md) gesetzt, statt sie zu streichen oder zu belegen.
- Die zweite Fassung des [Betriebshandbuchs](/quellen/betriebshandbuch.md) ändert die Bereitschaftszeit; Seiten, die die ältere Fassung belegen, zeigt `./brain vergleich`.

### Laufzeit

- Das Tabellenblatt der [Planung](/quellen/planung.md) wurde in Blöcken zu je 50 Zeilen gelesen; die Stellenliste (`./brain auszug --stellen`) hat die Aufteilung vorgegeben.

### Stabilität

- Kein Abbruch, kein Umweg von Hand.

### Tokenverbrauch

- Nicht gemeldet.

### Steuerung

- Keine Anweisung war wirkungslos; der Hinweis, Widersprüche zu markieren, kam beim Betriebshandbuch zum Tragen.

### Zugang

- Das gescannte Formular `scan-formular` liegt ohne Textebene vor; es wurde noch nicht ingestiert und braucht eine Transkription.

## Umgesetzt

Nichts: Die Retro hat in diesem Beispiel keine Verbesserung am Unterbau selbst umgesetzt.

## Offene Vorschläge

- **Transkription des gescannten Formulars** (Grenze: Inhalt in `content/`, die Kuratierenden entscheiden): Ohne sie bleibt eine Quelle unlesbar.
- **Mündliche Angaben ablegen** (Grenze: betrifft das Seitenformat): Die Bearbeitungsfrist stammt aus einer mündlichen Auskunft und hat keinen festen Ablageort; ein Quellentyp dafür würde die Marke U-2 auflösbar machen.
