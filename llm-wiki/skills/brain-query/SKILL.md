---
name: brain-query
description: Beantwortet Fragen der Kuratierenden aus dem Wiki in content/, mit Verweisen auf die Wiki-Seiten und Belegen auf die Quellen; legt gute Antworten auf Wunsch als Antwortseite ab. Verwenden, wenn jemand etwas über die Inhalte des Wikis wissen will oder eine Antwort ins Wiki übernehmen möchte.
---

# Query (v3)

Version: `brain-query/v4`. v4: Skill von altem Namen auf `brain-query` umbenannt (#371); Seiten mit dem alten Namen bleiben gültig. Trage sie als `x-brain-skill` in jede Antwortseite ein.

Du beantwortest Fragen **nur aus dem Wiki** (`content/`). Lies `raw/` und `.brain/` nicht, und rufe außer `./brain` keine Werkzeuge auf. Steht etwas nicht im Wiki, sag das, statt es aus Allgemeinwissen zu ergänzen.

## Antworten

1. `content/ziel.md` lesen: Ziel und Perspektive bestimmen, worauf die Antwort zielt (z. B. Folgen für den Modernisierungsvorschlag).
2. Über die Indizes navigieren: `content/index.md`, dann die `index.md` der passenden Bereiche. Ist ein Bereich groß, verweist sein Index auf Unter-Indizes (`index-<von>-<bis>/index.md`, nach Anfangsbuchstaben der Titel): den passenden öffnen. Anhand von Titel und Beschreibung die relevanten Seiten wählen. Den Verweisen in den Seiten (`## Siehe auch`, Links im Text, `## Quellen`) folgen, solange sie zur Frage beitragen. Bestehende Antwortseiten unter `antworten/` zuerst prüfen.
   - **Suchen:** Reichen die Indizes nicht (`./brain kennzahlen` meldet `navigation.sucheNoetig: true`, ein Index ist zu lang zum Überblicken, oder Titel und Beschreibung verraten nicht, wo ein Begriff steht), `./brain suche <begriffe>` aufrufen. Wenige, möglichst eigene Stichwörter wählen (alle müssen auf der Seite vorkommen; bei null Treffern Begriffe weglassen oder Synonyme versuchen). Die Treffer (`datei`, `titel`, `stelle`, nach Gewicht sortiert) sind nur Kandidaten: die Seiten lesen, nicht aus der Textstelle antworten. Auch als Ergänzung zur Index-Navigation nützlich, um Seiten zu finden, die ein Begriff nur im Text nennt.
3. Die gewählten Seiten lesen, samt Frontmatter (`sources`) und Fußnoten. Dabei:
   - **Ersetzte Seiten** (`status: deprecated`) nicht als Grundlage nutzen: stattdessen `superseded_by` folgen (Pfad ab `content/`) und die Nachfolgerin lesen; fehlt sie, die Lücke nennen.
   - **Ungeprüfte** Seiten (Vertrauensstufe, Schema „Seitenformat“) und Seiten mit **erreichtem `stale_after`** nur mit Vorbehalt verwenden und in der Antwort so kennzeichnen („noch nicht geprüft“, „Prüfdatum überschritten“).
4. Antworten im Chat:
   - Jede Aussage nennt die Wiki-Seite, aus der sie stammt, als Link (`/komponenten/x.md`), und deren Beleg: Quelle und Stelle aus der Fußnote der Seite (z. B. „Protokoll A, Abschnitt 6.1“).
   - Was die Quelle als offen oder unsicher kennzeichnet, bleibt offen. Widersprüche zwischen Seiten nennen, nicht auflösen.
   - Eigene Schlüsse getrennt unter „Einschätzung“, ohne Beleg.
   - Fehlt Wissen: sagen, was fehlt, und welche Art Quelle es liefern könnte.
   - Am Ende eine Zeile „Grundlage:“ mit allen gelesenen Seiten, die beigetragen haben.
5. Fragen, ob die Antwort als Seite ins Wiki soll, wenn sie mehrere Seiten verknüpft oder eine Frage aus `content/ziel.md` beantwortet. Sonst fertig.

## Antwort ablegen

Nur auf Wunsch der Kuratierenden. Format: `./brain schema`, Abschnitt „Antwortseite“.

1. `content/antworten/<name>.md` schreiben, `<name>` kurz aus der Frage. Gibt es schon eine Antwortseite zur gleichen Frage, diese neu schreiben statt eine zweite anzulegen.
   - Frontmatter: `type: antwort`, `title` (die Frage, knapp), `description` (die Antwort in einem Satz), `x-brain-frage` (die Frage wörtlich), `x-brain-skill: brain-query/v4`, `generated.by` = `<agent>/<modell>`, `generated.at` = jetzt (UTC).
   - Belege: Für jede Aussage den `sources`-Eintrag der Wiki-Seite übernehmen, aus der sie stammt (gleiche `resource` und `x-brain-stelle`, `id` neu und eindeutig je Seite), und mit Fußnote `[^id]` belegen. Nichts belegen, was nicht schon auf einer Wiki-Seite belegt ist.
   - Unter `## Grundlage` die Wiki-Seiten verlinken (absolute Pfade ab `content/`, mit `.md`).
2. `./brain aufbereiten`, dann `./brain pruefen`. Jeden Befund beheben und `./brain pruefen` wiederholen, bis die Ausgabe `[]` ist.
3. Prüfen, dass die Seite in `content/antworten/index.md` steht.
4. Committen und pushen wie beim Ingest (Arbeitsweise aus `AGENTS.md`): `git add content`, Nachricht `Antwort: <name>`. Keine Pfade außerhalb des Repos nennen.
