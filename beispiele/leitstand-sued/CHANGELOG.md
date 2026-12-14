# Changelog der Engine

<!-- Erzeugt von ./brain aufbereiten aus changelog-daten.json. Nie von Hand bearbeiten; die Daten aktualisiert dev/changelog-holen.ts aus den gemergten Merge Requests. -->

## 2026-12-11

- Beispiel-Instanz Leitstand Süd mit Anleitung und Szenarien (MR !474, Ticket #376)
- Portal mit Wechsel zwischen Brains (MR !473, Ticket #375)
- Registry und Oberflächen-Start je Brain (MR !472, Ticket #374)
- Format 2 und ./brain migrieren: Umbenennung als erste Migration (MR !471, Ticket #373)
- Befehl, Umgebungsvariablen, .brain/ und brain-ui auf brain umbenennen (MR !470, Ticket #372)

## 2026-12-10

- Skills auf brain-* umbenennen (MR !469, Ticket #371)
- anlegen: Brain ohne Engine-Material, arc42 auf Abruf (MR !468, Ticket #370)
- Launcher und einrichten: Engine pro Klon finden (MR !467, Ticket #369)
- Skill-Katalog: Anleitung per Befehl, Stubs, Prüfung (MR !466, Ticket #368)
- Format-Modul: Layout je Version, anlegen baut daraus (MR !465, Ticket #367)
- Synthetisches Fixture-Brain Format 1 und Test-Hilfe (MR !464, Ticket #366)
- Feldnamen zentral, auf das Format des Brains eingestellt (MR !463, Ticket #365)
- Brain-Zugang: Konfiguration mit Format-Version, Prüfung im CLI (MR !462, Ticket #363)
- ADR 0007 und Glossar-Begriffe für die Entkopplung (MR !461, Ticket #362)
- UI: recent-notes aktivieren, Analytics abschalten, baseUrl setzen (MR !450, Ticket #356)

## 2026-12-09

- Markdown-Adapter v2: Miro-SVG-Exporte als Klartext lesen (MR !434, Ticket #345)
- OKF-Metafelder nutzen: Vertrauensstufe, Verfallsdatum, Ablösung, Format-Version (MR !409, Ticket #337)
- Projektregel: Specs tragen das Label Spec (MR !407, Ticket #343)
- Spec #327: arc42-Bereich im Wiki (MR !406, Ticket #327)
- Inhalt: Word-Stellen auf neues Format umstellen (MR !398, Ticket #324)
- Word-Stellen bei teilnummerierten Überschriften (MR !397, Ticket #324)
- Sprechende Kennung bei Auswahl und Hinweis beim Rechnerwechsel (MR !394, Ticket #320)
- Transkription für Folien und PDF-Seiten, Hinweis bildlastig (MR !393, Ticket #319)
- Word-Stellen: Nummer aus dem Überschriftentext (MR !392, Ticket #317)
- Excel-Stellen: Blattname und Zeilenbereiche (MR !391, Ticket #317)
- Stil und Hook: installierte Fremd-Skills ausnehmen (MR !389, Ticket #323)
- Ingest-Skill v21: Zitate je Kartenzeile, keine Zahlen aus Namen in Sätzen (MR !387, Ticket #322)
- ./wiki suche: einfache Volltextsuche (MR !381, Ticket #314)
- Gestufte Indizes: einstellbare Grenze, Unter-Indizes (MR !378, Ticket #313)
- Typecheck für den TypeScript-Unterbau (MR !377, Ticket #315)
- beleg-fehlt als Prüfregel, Ingest und Lint-Stichprobe (#312, Stufe 4-6) (MR !376, Ticket #312)
- fassungen --extern --bekannte: bekannte Quellen auf Änderungen prüfen (MR !372, Ticket #311)

## 2026-12-08

- Neuausrichtung nach Zieländerung: Nach-Ingest und Lint-Vorschläge (MR !369, Ticket #309)
- Herkunft bestehender Quellen: Zuordnung per Prüfsumme, Hinweis herkunft-unbekannt (MR !362, Ticket #306)
- Wiki anlegen: ./wiki anlegen und Skill wiki-anlegen (MR !359, Ticket #304)
- Retro: lug-verfahren (MR !356, Ticket #301)
- Ingest: lug-verfahren mit neuer Fassung (MR !355, Ticket #301)
- vergleich: umsortierte Stellen, betroffen nur bei geändertem Inhalt (MR !354, Ticket #301)
- vergleich: umbenannte Stelle mit gleichem Text gilt als verschoben (MR !353, Ticket #301)
- Neue Fassung: ./wiki vergleich und verified-veraltet (MR !352, Ticket #301)
- Externe Quellen als Fassungen (MR !351, Ticket #298)
- Retro: ws1-folien (MR !350, Ticket #302)
- Ingest: ws1-folien (MR !349, Ticket #302)
- PDF- und PowerPoint-Adapter (MR !348, Ticket #302)
- Retro: paket-ws1-fotos, ingest/v9 (MR !347, Ticket #300)
- Ingest: drei Workshop-Fotos (MR !346, Ticket #300)
- Bild-Adapter mit Transkription (MR !345, Ticket #300)
- Retro: Zeitstempel messen und Paket-Commits trennen (MR !344, Ticket #299)
- Ingest: Paket ws1-tabellen (MR !343, Ticket #299)
- Excel-Adapter und Paket-Ingest (MR !342, Ticket #299)
- Retro: leere Vorlage per Skript erkennen (MR !340, Ticket #297)
- Retro-Skill, Retro-Bereich und ./wiki kennzahlen (MR !339, Ticket #297)
- Widerspruchsmarke und Prüfkorb (MR !338, Ticket #296)
- Belegprüfung in zwei Stufen (MR !337, Ticket #295)
- Query-Skill und Antwortseite (MR !335, Ticket #292)
- Ingest: ws1-ist-stand (MR !334, Ticket #294)
- Word-Adapter (docx) und Ingest-Skill v1 mit Fachseiten (MR !333, Ticket #294)
- Init-Skill und Ziel-Seite (MR !332, Ticket #293)
- LLM-Wiki-Unterbau: Durchstich mit ./wiki im Container (MR !331, Ticket #291)
