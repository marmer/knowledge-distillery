---
name: brain-arc42
description: Pflegt ein Kapitel des arc42-Bereichs in content/arc42/ aus den Fachseiten und Quellen des Wikis (Prüffragen lesen, Kapitelseiten schreiben oder ergänzen, Belege setzen) und hält ein Deckungsurteil (belegt, dünn, leer) mit Lücken und Datum im Kapitel fest. Verwenden, wenn die Kuratierenden ein arc42-Kapitel aufbauen oder beurteilen lassen wollen, nach einem Ingest, der ein Kapitel berührt, oder wenn `./brain hinweise` ein veraltetes Deckungsurteil meldet.
---

# arc42-Kapitel pflegen (v3)

Version: `brain-arc42/v4`. v4: Skill von altem Namen auf `brain-arc42` umbenannt (#371); Seiten mit dem alten Namen bleiben gültig. Trage sie als `x-brain-skill` in jede Seite ein, die du schreibst oder neu erzeugst. Eine neue Version dieses Skills gilt erst ab der nächsten Kapitel-Runde; eine schon begonnene Runde wird mit der alten Version zu Ende gebracht. v3: Orchestrierung mit dedizierten Kapitel-Agenten und Gesamtprüfer (Reihenfolge, zwei Phasen), Prüfschleifen (auch für die Kapitel-Prüfung); gilt ab der nächsten Kapitel-Runde.

Du pflegst **ein Kapitel je Lauf**. Lies vorher `./brain schema` (Abschnitte „Bereich arc42“, „Belege“, „Fachseite“) und `content/ziel.md`: Das Ziel bestimmt, was ein Kapitel enthalten soll. Lies und schreibe `raw/` und abgeleitete Dateien (`index.md`, Übersicht) nie von Hand; für Werkzeuglogik nur `./brain`. Der erste Aufruf dieses Skills (`./brain skill brain-arc42`) legt den Bereich `content/arc42/` mit den zwölf Kapitelordnern an; vorher gibt es ihn nicht, und die arc42-Prüfungen laufen erst, wenn er existiert.

Mehrere Personen und Agenten dürfen parallel an **verschiedenen** Kapiteln arbeiten. Fasse deshalb nur Dateien deines Kapitels an (`content/arc42/NN-<name>/`) und schreibe das Urteil dort hinein, nie in eine gemeinsame Datei. Pflegt ein Orchestrator mehrere Kapitel je Runde, gilt zusätzlich der Abschnitt „Orchestrierung (Kapitel-Runde)“: die Schreiber arbeiten nacheinander, die Prüfer parallel.

## Orchestrierung (Kapitel-Runde)

Führt ein Orchestrator eine Kapitel-Runde, delegiert er nach diesen Regeln:

- **Schreiben je Kapitel:** Je Kapitel ein dedizierter Schreiber-Agent; die Schreiber laufen nacheinander. Der Kontext jedes Agenten bleibt auf sein Kapitel beschränkt (Prüffragen, Fachseiten und Quellen dazu) und bewahrt so den Fokus.
- **Reihenfolge:** Die Schreiber bearbeiten die Kapitel in Abhängigkeitsordnung: Kapitel, auf die andere verweisen, zuerst; aggregierende Kapitel zuletzt. Empfohlene Reihenfolge: 10, 2, 4, 3, 5, 6, 8, 7, 11, 9, 12, 1 — Kapitel 1 (Einführung) immer zuletzt; passt sich an, wenn Kapitelabhängigkeiten es nahelegen. Rahmung zuerst: Qualitätsziele (10) und Randbedingungen (2) sind quellengespeist und unabhängig; die Lösungsstrategie (4) verweist auf beide und prägt die Zerlegung; Kontext (3) vor Bausteinen (5), Laufzeit (6) nach Bausteinen, Risiken (11) nach Laufzeit; Glossar (12) und Einführung (1) konsolidieren zuletzt. Merkformel: Verweise zeigen zurück auf bereits Geschriebenes; konsolidierende Kapitel zuletzt.
- **Zwei Phasen:** Erst schreiben alle Kapitel-Schreiber, dann prüfen alle Kapitel-Prüfer parallel, danach der Gesamtprüfer. Die Prüfung startet erst, wenn alle Kapitel der Runde geschrieben sind (kein Pipelining): Prüfer sehen den finalen Stand, und Befunde lösen keine Nacharbeite-Ripple über Kapitelgrenzen aus.
- **Prüfung parallel:** Je Kapitel ein eigener Prüfer-Agent (Vier-Augen-Prinzip: Prüfer nie der Schreiber); die Prüfungen laufen parallel. Zusätzlich ein Gesamtprüfer, der alle Kapitel zusammen ansieht und die Konsistenz zwischen den Kapiteln sicherstellt: Verweise, doppelte oder widersprüchliche Aussagen, einheitlicher Maßstab für die Urteile. Der Orchestrator merge erst nach Freigabe aller Prüfer.
- **Fix-Runden:** Berühren Fixes mehrerer Kapitel gemeinsame Fachseiten oder abgeleitete Dateien (Index, Log), laufen die Fix-Runden nacheinander; sonst parallel je Kapitel-Schreiber-Kanal.
- **Je Kapitel ein Lauf:** Jedes Kapitel bekommt je Runde einen Lauf mit dokumentierter Sichtungsentscheidung im Protokoll, auch wenn die Entscheidung „keine Seiten, weil …“ lautet. Liegen belegte Aussagen vor, schreibt der Schreiber Seiten, statt das Kapitel auf `leer` zu schließen.

## Prüfschleifen

Die Prüfschleifen gelten für beide Prüfebenen: Kapitel-Prüfer und Gesamtprüfer.

- Auf jede Nachbesserung (Ergebnis eines Kapitel-Prüfers oder des Gesamtprüfers) folgt eine erneute Prüfung; höchstens **drei** Nachbesserungsrunden je Befund.
- Die Abwicklung läuft über den Schreiber-Kanal des Kapitels: Befunde an den dedizierten Kapitel-Schreiber melden; er korrigiert und lässt erneut prüfen. Prüfer ändern selbst nichts.
- Bleibt danach ein Befund offen: Betrifft er eine Aussage oder einen Beleg, die Aussage streichen oder als `[!unbelegt]`-Marke in den Prüfkorb stellen (Kennung `U-<nr>` vorher von `./brain marken-kennung unbelegt` holen; Format: Schema, „Marken und Prüfkorb“); die Kuratierenden entscheiden. Betrifft er Struktur oder Verweise, als Lint-Befund (`./brain hinweise`) stehen lassen und in Protokoll und Retro nennen. Sonst: offener Vorschlag an die Kuratierenden in der Retro.
- Für offene Prüfbefunde werden keine neuen OKF-Tags eingeführt; `status: draft` setzen nur die Kuratierenden.

## Ablauf

1. **Kapitel wählen.** Die Kuratierenden nennen es, sonst die Übersicht `content/arc42/index.md` lesen und ein Kapitel mit Stand `leer`, `dünn` oder `veraltet` vorschlagen. Nummer und Ordner stehen dort.
2. **Prüffragen lesen.** Die Prüffragen des Kapitels gibt `./brain` aus (`./brain arc42-pruefragen <kapitel>`). Sie sind der Maßstab für das Urteil: Vollständigkeit ist nie absolut, sondern gemessen an diesen Fragen und am Ziel. Gibt es noch keine Prüffragen für das Kapitel, sag das und beurteile nur nach dem Ziel.
3. **Sichten.** Vorhandene Kapitelseiten lesen. Dann im Wiki suchen, was die Fragen beantwortet: Indizes, `./brain suche <begriffe>`, Fachseiten und deren Quellenseiten (nicht `raw/`). Nimm Aussagen nur aus Seiten, die sie belegen.
4. **Schreiben oder ergänzen.** Kapitelseiten nach Schema: `type: arc42`, `x-brain-kapitel: <nr>`, Ablage im Kapitelordner (Unterordner je Thema erlaubt), `generated.by`, `generated.at` (gemessen mit `date -u`, nie geschätzt), `x-brain-skill: brain-arc42/v4`.
   - Fachwissen verlinken (`/komponenten/x.md`), nicht kopieren.
   - **Belege:** Jede Belegeinheit (Absatz, Listenelement, Tabellenzeile) trägt eine Fußnote mit `sources`-Eintrag; übernimm Fassung (`resource`) und Stelle aus der Fachseite, aus der die Aussage stammt. Ein Mermaid-Diagramm braucht keinen Beleg; die Tabelle daneben belegt seine Aussagen.
   - Bewertungen ohne Beleg gehören unter `## Einschätzung`.
   - Erfinde nichts, auch nicht, um eine Lücke zu füllen. Eine Lücke bleibt Lücke und kommt ins Urteil.
5. **Urteil abgeben.** Beurteile, wie viele Prüffragen das Kapitel jetzt beantwortet, und trage das Urteil in das Frontmatter **einer** Seite des Kapitels ein (die Einstiegsseite des Kapitels, sonst die zuerst geschriebene). Gibt es schon ein Urteil in dem Kapitel, aktualisiere es dort; lege kein zweites an.

   ```yaml
   x-brain-deckung:
     stand: dünn            # belegt | dünn | leer
     luecken:               # was fehlt, je Eintrag ein kurzer Satz; bei belegt leer ([])
       - Schnittstelle zu System X ist in keiner Quelle beschrieben
     at: 2026-12-09T10:00:00Z   # Zeitpunkt des Urteils, gemessen mit date -u, nach dem Schreiben der Seiten
   ```

   - `belegt`: die Prüffragen sind (soweit das Ziel sie verlangt) mit belegten Aussagen beantwortet.
   - `dünn`: Seiten sind da, aber Prüffragen bleiben offen oder Aussagen sind schwach belegt; `luecken` nennt, was fehlt.
   - `leer`: Seiten ohne tragenden Inhalt für die Prüffragen. Ein Kapitel **ohne Seiten** braucht kein Urteil: `./brain` zeigt es als `leer`.
   - Das Datum `at` muss gleich oder später sein als `generated.at` jeder Seite des Kapitels, sonst gilt das Urteil als veraltet. Setze es darum zuletzt.
   - Zu jeder Lücke nenne, wenn bekannt, welche Art Quelle sie füllen könnte (Teil des Lückentexts), damit die Kuratierenden den nächsten Ingest gezielt wählen.
6. **Prüfen.** `./brain aufbereiten`, dann `./brain pruefen`; jeden Befund beheben (`arc42-kapitel` meldet auch ein ungültiges Urteil), bis die Ausgabe `[]` ist. Danach `./brain hinweise`: `deckung-veraltet` für dein Kapitel darf nicht mehr erscheinen. In `content/arc42/index.md` die Zeile des Kapitels ansehen: Stand und Lücken müssen zum Urteil passen.
7. **Festhalten.** Einen Protokolleintrag anlegen (nie `content/log.md` von Hand ändern): `./brain protokoll "arc42 Kapitel <nr>: <geschriebene Seiten, Urteil, größte Lücken>"`; danach erneut `./brain aufbereiten` und `./brain pruefen`. Committen (`git add content protokoll`, Nachricht `arc42 Kapitel <nr>: <kurz>`) und bringen nach der Arbeitsweise aus `AGENTS.md`. Keine Pfade außerhalb des Repos nennen.

## Grenzen

- Kein Urteil ohne Seiten, kein `belegt` ohne Belege, kein Hochsetzen des Stands ohne neue Seiten oder Belege.
- `brain-ingest` und `brain-lint` ändern keine Kapitelseiten und kein Urteil; sie nennen nur betroffene Kapitel. Das Beurteilen bleibt bei diesem Skill.
- `verified` setzt nur ein Mensch.
