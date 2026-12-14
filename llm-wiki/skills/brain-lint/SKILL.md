---
name: brain-lint
description: Gesundheitsprüfung des Wikis in content/ – Skriptprüfungen mit ./brain pruefen und ./brain hinweise plus inhaltliche Prüfung durch den Agenten (veraltete Aussagen, wichtige Begriffe ohne eigene Seite, fehlende Verweise, Lücken). Behebt Funde, setzt Marken oder nennt Vorschläge und hält das Ergebnis im Log fest. Verwenden, wenn die Kuratierenden einen Lint verlangen, nach größeren Paketen oder vor einer Abnahme.
---

# Lint (v15)

Version: `brain-lint/v15` (Änderungshistorie in `docs/skill-historie/brain-lint.md` der Engine, nicht Teil der Anleitung). Trage die Version als `x-brain-skill` in jede Seite ein, die der Lint neu schreibt.

Der Lint hält das Wiki gesund. Alles Festlegbare prüft `./brain`; du übernimmst nur, was ein Urteil braucht. Lies vorher `./brain schema` (Seitenformat, Belege, Marken, Verweise) und `content/ziel.md` (was für das Ziel wichtig ist). Lies und schreibe `raw/` und `index.md` nie von Hand.

## Grenzen

| Fund | Was du tust |
|---|---|
| Befund von `./brain pruefen` | **beheben**, bis `pruefen` `[]` meldet. Zu `beleg-fehlt` (Belegeinheit ohne Fußnote): tragende Stelle suchen, Beleg ergänzen und mit der Belegprüfung des Skills `brain-ingest` (Schritt 6) prüfen; sonst Aussage streichen oder als `[!unbelegt]` markieren; reine Einordnung unter `## Überblick`, Bewertung unter `## Einschätzung` (Schema, „Belegabdeckung“) |
| Befund `marken-kennung` (Marke ohne Kennung, Kennung mit falschem Buchstaben oder gleicher Kennung mit abweichendem Kurztitel) | **beheben**: `./brain marken-kennung <widerspruch\|unbelegt>` aufrufen und die Kennung in den Markenkopf schreiben; bei abweichendem Kurztitel die Titel angleichen. Nummern nie erfinden oder wiederverwenden (Schema, „Marken und Prüfkorb“) |
| fehlender Verweis zwischen bestehenden Seiten, verwaiste Seite | **beheben**: Verweis im Text oder unter `## Siehe auch` setzen |
| Quelle mit unbekannter Herkunft | **beheben**, wenn `.local/externe-quellen.txt` schon Einträge hat: `./brain fassungen --extern --nur-zuordnen` ausführen und `zugeordnet` committen (Schema, „Externe Quellen“, Herkunft). Bleibt die Quelle danach ohne Herkunft (oder `kopie-abweichend`): **vorschlagen** (Ordner des Originals eintragen bzw. die abweichende Kopie klären); nie selbst Pfade suchen oder eintragen |
| Quellenseite mit veraltetem Ziel-Stand (`ziel-stand-veraltet`) | **vorschlagen**: Quellen zum Nachlesen (Nach-Ingest, Skill `brain-ingest`), sortiert nach Bezug zu den neuen Zielteilen; den Vermerk nie ohne erneutes Lesen hochsetzen. Meldet der Hinweis die Ziel-Seite selbst (Stand fehlt): Skill `brain-ziel` |
| Seite, die durch das neue Ziel unwichtig geworden ist | **vorschlagen**: nennen, mit dem Zielteil, der weggefallen ist; nie löschen, kürzen oder umschreiben |
| Seite mit erreichtem Verfallsdatum (`stale-after`) | **neu prüfen**, nicht als falsch behandeln: Aussagen gegen die Quellen der Seite lesen; stimmen sie noch, den Kuratierenden ein neues `stale_after` nennen (nur wenn Quelle oder Ziel einen Zeitraum nennen, sonst das Feld streichen vorschlagen); haben sich Quellen geändert, Seite nach `brain-ingest` neu erzeugen. Ein Datum erfindest du nie; Befund `stale-after-form` (nicht lesbarer Wert) beheben oder Feld entfernen |
| Ersetzte Seite ohne Nachfolgerin, Nachfolger ohne `deprecated`, Verweis auf ersetzte Seite (`abgeloest-ohne-nachfolger`, `nachfolger-ohne-deprecated`, `verweis-auf-abgeloeste`) | **beheben** nur den Verweis auf die ersetzte Seite (auf die Nachfolgerin umstellen); `status` und `superseded_by` setzt oder ändert nie der Lint: **vorschlagen** an die Kuratierenden. Befunde `status-wert` und `superseded-by-ziel`: den Fehler nennen und Korrektur vorschlagen (Feld setzen nur die Kuratierenden) |
| veraltete Antwortseite | **beheben**: Frage aus `x-brain-frage` nach dem Skill `brain-query` neu beantworten und die Seite neu schreiben |
| Aussage, die eine andere Seite oder Quelle widerlegt; Aussage ohne tragenden Beleg | **markieren**: Marke mit Kennung aus `./brain marken-kennung <art>` (`> [!widerspruch] W-<nr> …` bzw. `> [!unbelegt] U-<nr> …`) nach Schema, Abschnitt „Marken und Prüfkorb“; steht die widersprüchliche Aussage auf mehreren Seiten, tragen alle dieselbe Kennung; nie selbst auflösen |
| Kapitel des Bereichs arc42 mit Lücken, ohne Urteil oder mit veraltetem Urteil | **melden** (Hinweis, kein Befund) und **vorschlagen**: Kapitel neu beurteilen (Skill `brain-arc42`) und Quellen nennen, die eine Lücke füllen könnten; nie Kapitelseiten oder Urteil ändern |
| wichtiger Begriff ohne eigene Seite, Lücke gegenüber dem Ziel, neue Seitentypen | **vorschlagen**: im Log-Eintrag und den Kuratierenden nennen; keine neue Fachseite ohne Ingest (Belege kommen nur aus Quellen) |

Ändere keine Aussage inhaltlich ohne Beleg aus einer Fassung. Ein Verweis, den du ergänzt, ändert die Aussage nicht: `generated` bleibt dann unverändert.

## Stichprobe

Der Lint läuft in zwei Umfängen. **Voll** (Kuratierende verlangen ihn, nach größeren Paketen, vor einer Abnahme): alle Schritte über das ganze Wiki. **Stichprobe** (Aufruf durch die Retro, siehe Skill `brain-retro`): Schritt 1 und 4 (Skript) laufen über das ganze Wiki, weil sie keine Tokens kosten (dauern aber mehrere Minuten); die inhaltliche Prüfung (Schritt 3) und die Hinweise (Schritt 2) betreffen nur **5 Seiten** je Lauf. Auswahl: zuerst die Seiten, die seit dem letzten Lint-Eintrag in `content/log.md` neu geschrieben wurden (`git log --name-only --since=<Datum>` auf `content/`), dann aufgefüllt mit den Inhaltsseiten, deren `generated.at` am ältesten ist (Fach- und Quellenseiten; keine Antwort-, Ziel-, Retro- und Prüfkorbseiten). Im Log steht die Zeile dann mit `Stichprobe, 5 Seiten` und den Namen der Seiten.

## Ablauf

1. **Skript:** `./brain pruefen` und `./brain hinweise`. Befunde von `pruefen` zuerst beheben.
   - Der Lauf über das ganze Wiki dauert bei großen Wikis mehrere Minuten und gibt keine Zwischenausgabe; die Ausgabe `[]` kommt erst am Ende. `./brain pruefen content/<seite>.md` begrenzt nur die ausgegebenen Befunde auf diese Seiten; der Lauf selbst dauert gleich lang (Container-Start und Regeln über das ganze Wiki).
   - Den Lauf im Hintergrund starten (Bash mit `run_in_background`) und die Ausgabe in eine Datei schreiben, etwa `./brain pruefen > .brain/pruefen.json 2>&1`; die Datei danach lesen, statt mit `| head` zu puffern.
2. **Hinweise** nach der Tabelle oben bearbeiten:
   - `verwaist`: Seiten suchen, die das Thema nennen (Titel, Begriff), und dort verlinken; meist die Quellenseite (`## Verwendet in`) oder eine verwandte Fachseite. Gibt es keine passende Stelle, als Vorschlag nennen.
   - `herkunft-unbekannt`: nach der Tabelle oben (selbst zuordnen ist erlaubt, eintragen nicht).
   - `herkunft-nicht-aufloesbar`: Der Name der Quelle fehlt in `.local/externe-quellen.txt` dieses Rechners (z. B. nach einem Rechnerwechsel). Nur den Kuratierenden melden (Eintrag mit identischem Namen, dann `--nur-zuordnen`; Schema „Externe Quellen“); selbst eintragen darfst du nicht.
   - `stale-after`: Verfallsdatum erreicht. Die Seite neu prüfen (überfällig heißt nicht falsch), Ergebnis den Kuratierenden nennen; kein neues Datum erfinden.
   - `abgeloest-ohne-nachfolger`, `nachfolger-ohne-deprecated`: den Kuratierenden melden (Nachfolgerin nennen bzw. `deprecated` klären); nie selbst setzen.
   - `verweis-auf-abgeloeste`: Verweis auf die Nachfolgerin umstellen (steht sie nicht fest, als Vorschlag nennen).
   - `antwort-veraltet`: die genannten Seiten mit der Antwort vergleichen. Stimmt sie noch, die Antwort trotzdem nach `brain-query` neu erzeugen (neues `generated.at`), sonst neu beantworten.
   - `ziel-stand-veraltet` (**Neuausrichtung**): Gibt es solche Hinweise zu Quellenseiten, zuerst klären, was sich am Ziel geändert hat: mit den Befehlen aus dem Schema („Nach-Ingest“) für den kleinsten gemeldeten Vermerk (Ausgangspunkt über den Stand-Wert im Diff, nicht über Commit-Nachrichten). Daraus die **neuen Zielteile** (hinzugekommene oder geänderte Ziele, Bereiche, Anweisungen für den Ingest) und die **weggefallenen** notieren. Dann je gemeldeter Quelle aus Quellenseite (Beschreibung, Inhalt) und `## Verwendet in` einschätzen, wie viel sie zu den neuen Zielteilen beitragen kann, und die Quellen in drei Stufen vorschlagen: **zuerst** (behandelt ein neues Zielteil direkt), **später** (berührt es), **kaum** (kein erkennbarer Bezug; Nachlesen nur, um den Vermerk zu setzen). Je Quelle ein Satz Begründung. Den Nach-Ingest selbst startest du nicht; das entscheiden die Kuratierenden.
   - **Unwichtig Gewordenes:** Fachseiten, die nur zu weggefallenen Zielteilen gehören (Bereich gestrichen, Schwerpunkt entfallen), als Vorschlag nennen („unter dem neuen Ziel vermutlich unwichtig: …, weil …“). Nie löschen, kürzen, umschreiben oder verschieben; auch keine Marke setzen, denn die Aussagen bleiben richtig.
3. **Inhaltlich prüfen**, je Bereich über die Indizes (`content/index.md`, dann die Bereichsindizes, bei großen Bereichen deren Unter-Indizes `index-<von>-<bis>/`):
   - **Veraltete Aussagen:** Sagen zwei Seiten zum selben Gegenstand Verschiedenes, oder steht auf einer Fachseite ein älterer Stand als auf einer Quellenseite mit neuerer Fassung? → markieren.
   - **Begriffe ohne eigene Seite:** Begriffe, Komponenten, Rollen oder Abläufe, die auf mehreren Seiten vorkommen oder für das Ziel wichtig sind, aber keine eigene Seite haben → vorschlagen.
   - **Fehlende Verweise:** Seite nennt eine andere Seite beim Namen, verlinkt sie aber nicht → beheben.
   - **arc42-Deckung** (nur wenn `content/arc42/` existiert; ganzes Wiki, auch in der Stichprobe): `./brain kennzahlen` liefert unter `arc42.kapitel` je Kapitel Stand (`belegt`, `dünn`, `leer`, `nicht beurteilt`), Seitenzahl, Lücken und `veraltet`, unter `arc42.gesamt` die Summen. Das ist ein **Hinweis, kein Befund**: Meldung je Kapitel mit Stand und Lücken, zusammen mit `deckung-veraltet` aus `./brain hinweise`. Für jedes Kapitel mit Lücken (`dünn`, `leer` trotz Seiten) und jedes `nicht beurteilt` oder `veraltet` nennst du als **Vorschlag**: das Kapitel mit dem Skill `brain-arc42` beurteilen bzw. neu beurteilen, und **Quellen, die eine Lücke füllen könnten**: Quellenseiten, die den Lückentext (Begriffe, Gegenstand) behandeln und noch nicht im Kapitel verwendet werden (Index, `./brain suche <begriffe>`, `## Verwendet in`), sowie noch nicht ingestierte Quellen laut Register, wenn ihr Name oder ihre Beschreibung passt. Je Lücke höchstens drei Quellen mit einem Satz Begründung. Kapitelseiten und Urteil änderst du nicht (Skill `brain-arc42`); ohne Bezug keine Quelle erfinden.
   - **Lücken:** Was das Ziel braucht (Abschnitt „Bereiche“ und „Offene Fragen“ der Ziel-Seite), aber im Wiki fehlt → vorschlagen, möglichst mit der Art Quelle, die es schließen würde.
4. `./brain aufbereiten`, dann `./brain pruefen` bis `[]` und `./brain hinweise` erneut; was übrig bleibt, ist ein Vorschlag.
5. **Log:** mit `./brain protokoll "<Zeile>"` einen eigenen Eintrag anlegen (nie `content/log.md` von Hand ändern, dann `./brain aufbereiten`), die Zeile lautet `Lint (Skill brain-lint/v15): …` (bei einer Stichprobe `Lint (Skill brain-lint/v15, Stichprobe, 5 Seiten: …): …`) mit den Zahlen vorher (Befunde, Hinweise je Art), behoben (mit Verweis auf die geänderten Seiten), markiert (Marken je Art) und den Vorschlägen (bei einer Neuausrichtung die Quellen zum Nachlesen je Stufe und das unwichtig Gewordene).
6. Committen wie ingestierte Inhalte (`AGENTS.md`): `git add content` und alles, was der Lauf unter `raw/` verändert hat (`raw/quellenregister.json` und die entfernte lose Kopie bei `zugeordnet`, `raw/markenregister.json` bei neuen Kennungen); Nachricht `Lint: <JJJJ-MM-TT>`.

## Ergebnis melden

Nenne den Kuratierenden: was behoben wurde, welche Marken neu im Prüfkorb stehen und die Vorschläge (je eine Zeile). Gibt es keine Funde, sag das.
