---
name: brain-retro
description: Rückschau nach einem Ingest auf Qualität, Laufzeit, Stabilität, Tokenverbrauch, Steuerung und Zugang; schreibt eine Retro-Seite in content/retro/, setzt erlaubte Verbesserungen am Unterbau selbst um und sammelt den Rest als offene Vorschläge. Verwenden am Ende jedes Ingests (bei Paketen nach je X Quellen) oder wenn die Kuratierenden eine Retro verlangen.
---

# Retro (v8)

Version: `brain-retro/v9`. v9: Engine-Änderungen laufen über Pull Requests (#28). v8: Verbesserungen am Unterbau laufen im Engine-Klon (Branch, Ticket, Tests grün, Merge Request, merge), Retro-Seiten bleiben im Brain-Repo (#378). v7: Skill von altem Namen auf `brain-retro` umbenannt (#371); Seiten mit dem alten Namen bleiben gültig. Trage sie als `x-brain-skill` in jede Retro-Seite ein. v6: Retro-Intervall bei Paketen präzisiert – nur ingestierte Quellen zählen, und der Intervallpunkt darf auf das Paketende zusammengezogen werden (Vermerk im Log); gilt ab der nächsten Retro.

Die Retro wertet aus, wie ein Ingest gelaufen ist, und macht den Unterbau (`llm-wiki/`) besser. Format der Retro-Seite: `./brain schema`, Abschnitt „Retro-Seite“. Rufe für alles Festlegbare nur `./brain` auf.

## Wann

- Am Ende jedes Ingests (Skill `brain-ingest`, letzter Schritt), über alle Quellen dieses Ingests.
- Bei Paketen zusätzlich nach je **X ingestierten Quellen**: X = 5, außer die Ziel-Seite (`content/ziel.md`, „Anweisungen für den Ingest“) nennt einen anderen Wert; übersprungene Quellen zählen nicht. Fällt der Intervallpunkt mitten in ein noch laufendes Paket und würde mit dessen parallelen Commits kollidieren, darf die Retro auf das Paketende zusammengezogen werden (im Log vermerken).
- Wenn die Kuratierenden sie verlangen, dann über den Zeitraum, den sie nennen.

## Grenzen

Diese Grenzen sind verbindlich; im Zweifel gilt die strengere Spalte.

| Die Retro darf … | Was | Bedingung |
|---|---|---|
| **automatisch** umsetzen, je Verbesserung ein eigener Commit | Skills (`llm-wiki/skills/`), Erläuterungen im Schema, Skripte, Regeln und Adapter (`llm-wiki/src/`) | nur, wenn das **Seitenformat gleich bleibt** und die Verbesserung **deutlich** ist (ein beobachtetes Problem tritt so nicht mehr auf) |
| nur **vorschlagen** (offener Vorschlag auf der Retro-Seite) | Seitenformat (Frontmatter-Felder, Abschnitte, Beleg- und Markenformat), Seitentypen und Bereiche, Änderungen an bestehenden Seiten in `content/` | die Kuratierenden entscheiden |

- **Wo gearbeitet wird.** Die Retro-Seite bleibt im Brain-Repo (`content/retro/`, Fachinhalt: eigener Branch, sofort mergen). Jede Verbesserung am Unterbau (Skills, Schema, Skripte, Regeln, Adapter) entsteht im **Engine-Klon** aus `.brain/engine.yaml`: eigener Branch, Ticket im Engine-Repo, `./brain test` grün, Pull Request, Auto-Merge, Klon auf `origin/main` ziehen. Jeder neue Adapter bekommt dort eine **synthetische Fixture**; echte Quellen verlassen das Brain-Repo nie. Folgerungen, die nicht sofort umgesetzt werden, werden Tickets im Engine-Repo und stehen als offene Vorschläge auf der Retro-Seite. Die Tabelle gilt für den Umfang, nicht für den Ort: „Commit“ heißt dort Commit im Engine-Klon.
- **Neue Skill-Version erst ab der nächsten Quelle.** Wer einen Skill ändert, erhöht seine Versionsnummer (Überschrift und `Version:`). Eine Quelle, deren Bearbeitung schon begonnen hat, wird mit der alten Version zu Ende gebracht.
- **Agentenprüfung → Skriptregel.** Hat der Agent etwas geprüft, das sich festlegen lässt (Zählen, Vergleichen, Muster, leere Dateien), wird daraus nach Möglichkeit eine Regel in `./brain pruefen` oder eine Meldung des passenden Befehls, test-first über `./brain test`. Was ein Urteil braucht (trägt die Stelle die Aussage?), bleibt beim Agenten.
- **Suche.** Große Bereiche teilt `./brain aufbereiten` selbst in Unter-Indizes (Grenze: `x-brain-index-grenze` auf der Ziel-Seite, Standard 100; `navigation.grenze`). Meldet `./brain kennzahlen` trotzdem `navigation.sucheNoetig: true` (ein Index hat auch nach der Aufteilung mehr Einträge als die Grenze) oder musste der Agent lange nach Seiten suchen, wird „Suche einführen“ ein offener Vorschlag. Die Suche gibt es bereits: `./brain suche <begriffe>` (Schema, „Indizes“) und der Query-Skill nutzt sie; die Retro prüft, ob sie gebraucht wird und ob ihre Treffer taugen, und schlägt höchstens eine Verbesserung vor (etwa eine Vektorsuche, wenn die Textsuche nicht mehr reicht). Die Retro führt keine neue Suche selbst ein.
- Fachinhalte (`content/`) ändert die Retro nur durch ihre eigene Retro-Seite.

## Ablauf

1. **Grundlage sammeln** für die Quellen seit der letzten Retro:
   - die Einträge in `content/log.md` und die Commits (`git log --stat`) dieser Ingests,
   - was der Ingest-Agent notiert hat: Dauer je Quelle, Befunde von `./brain pruefen`, Korrekturschleifen, Marken, Abbrüche, Probleme,
   - `./brain kennzahlen` (Quellen, Seiten, Marken, Belegabdeckung, größter Index und Unter-Indizes, die Vertrauensstufen `vertrauensstufen` (ungeprüft, maschinell, menschlich, gesamt; als Messwert festhalten und gegen die vorige Retro vergleichen: wächst der Anteil von Menschen geprüfter Seiten, oder bleibt alles ungeprüft?), bei eingerichtetem Bereich arc42 die Deckung `arc42.kapitel` und `arc42.gesamt`) und `./brain pruefen`,
   - die neueste Retro-Seite in `content/retro/` (ihre offenen Vorschläge).
1a. **Lint-Stichprobe:** den Skill `brain-lint` als Stichprobe laufen lassen (5 Seiten, siehe dort) und die Funde mit dem Ergebnis der Retro verbinden (Befunde, Hinweise, behoben, Vorschläge). Die Stichprobe zählt wie ein Ingest-Schritt: Änderungen daran gehen als Lint-Commit auf `main`.
2. **Messwerte** festhalten. Fehlt ein Wert (etwa Tokens, wenn der Agent sie nicht meldet, oder die Dauer), trage `null` ein und schreibe im Text „nicht gemeldet“; nie schätzen, ohne es so zu nennen.
3. **Auswerten** nach diesen Fragen, je mit Beobachtung und Beleg (Log, Commit, Befund):
   - **Qualität:** Tragen die Belege? Wie viele Befunde und Korrekturschleifen, wie viele Marken? Was wurde weggelassen und warum?
   - **arc42-Deckung** (nur mit Bereich arc42): Hat der Ingest die Deckung verbessert? Vergleiche `arc42.gesamt` (belegt, dünn, leer, nicht beurteilt, veraltet, `anteilBelegt`) und die Stände je Kapitel mit der vorigen Retro-Seite; nenne Kapitel, die sich bewegt haben oder trotz neuer Quellen auf `dünn`/`leer` blieben, und die größten Lücken aus `arc42.kapitel[].luecken`. Aus den Lücken und den Quellenvorschlägen der Lint-Stichprobe (Schritt 1a) folgt als offener Vorschlag, welche Quellen oder Kapitel als Nächstes dran sind; das Beurteilen selbst bleibt beim Skill `brain-arc42`. Die Zahlen gehören in die Messwerte (Herkunft `./brain kennzahlen`).
   - **Laufzeit:** Wo ging Zeit verloren (Adapter, Suche nach Stellen, Nacharbeit)?
   - **Stabilität:** Was brach ab, was musste von Hand umgangen werden?
   - **Tokenverbrauch:** Was wurde mehrfach oder unnötig gelesen?
   - **Steuerung:** Welche Anweisungen in `AGENTS.md` und den Skills haben in dem Zeitraum nichts bewirkt (No-ops) oder sind überholt (Sediment)?
   - **Zugang:** Welche Information fehlte dem Agenten, wo er sie brauchte (nicht auffindbar, nicht lesbar, nicht einsehbar)?
4. **Verbesserungen ableiten** und nach den Grenzen einordnen:
   - Automatisch erlaubt: umsetzen, je Verbesserung ein eigener Commit `Retro: <was>` auf dem Weg für technische Änderungen aus `AGENTS.md`. Code test-first; `./brain test` muss danach grün sein.
   - Sonst: als offenen Vorschlag aufschreiben, mit Grenze (warum nicht automatisch) und Nutzen.
   - Unklarer Nutzen: weder umsetzen noch vorschlagen, nur als Auffälligkeit nennen.
5. **Retro-Seite schreiben**: `content/retro/<JJJJ-MM-TT>-<quelle oder paket>.md` nach dem Schema. Offene Vorschläge der vorigen Retro-Seite übernehmen, sofern sie noch offen sind; so steht auf der neuesten Retro-Seite immer die vollständige Liste. Erledigte Vorschläge (umgesetzt oder von den Kuratierenden verworfen) wandern nach `## Erledigt`.
6. `./brain aufbereiten`, dann `./brain pruefen` bis `[]`. Committen wie ingestierte Inhalte (`AGENTS.md`), Nachricht `Retro: <quelle oder paket>`.

## Am Sessionende

Nenne den Kuratierenden die **offenen Vorschläge** der neuesten Retro-Seite (je eine Zeile mit Grenze) und die automatisch umgesetzten Verbesserungen mit ihren Commits. Gibt es keine, sag das.
