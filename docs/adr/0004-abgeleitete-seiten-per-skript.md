# Abgeleitete Seiten erzeugt ein Skript, nicht der Agent

Die `index.md` jedes Ordners und den Prüfkorb erzeugt allein `wiki aufbereiten` aus dem Frontmatter und den Widerspruchsmarken der Seiten. Der Agent schreibt sie nie von Hand. Das weicht von Karpathys Vorschlag ab, bei dem das LLM den Index pflegt. Wir tun es trotzdem, weil es Tokens spart und verhindert, dass Index und Seiten auseinanderlaufen. `log.md` schreibt weiter der Agent, weil es beschreibt, was passiert ist.

## Consequences

- Der Index ist nur so gut wie `title` und `description` im Frontmatter. Diese Felder sind deshalb für jede Seite verpflichtend.
- Ein Index, den ein Agent pflegt, könnte Seiten thematisch gruppieren. Der erzeugte Index gruppiert nur nach Ordnern. Wer eine Gruppierung will, muss sie über die Ordnerstruktur abbilden.
- Bleibt `wiki aufbereiten` aus, veraltet der Index. `wiki pruefen` meldet einen veralteten Index deshalb als Befund.
- Eine von Hand bearbeitete `index.md` wird beim nächsten Lauf überschrieben.

## Nachtrag: gestufte Indizes (Spec #290, Nachtrag 3)

Auch die Unter-Indizes großer Bereiche (`<ordner>/index-<von>-<bis>/index.md`) sind abgeleitete Seiten: `aufbereiten` erzeugt und entfernt sie, `pruefen` meldet veraltete. Sie liegen bewusst in eigenen Ordnern mit dem Dateinamen `index.md`, damit sie gültige OKF-Indexseiten sind (kein Concept-Frontmatter, kein wechselnder Zeitstempel) und in Quartz wie Bereichsindizes als Ordnerlink funktionieren. Die Grenze, ab der geteilt wird, steht auf der Ziel-Seite (`x-wiki-index-grenze`, Standard 100); die Teilung ist deterministisch (Anfangsbuchstaben der Titel).

## Nachtrag: Protokoll je Ingest (Spec #327, Ticket #329)

Auch `log.md` ist inzwischen abgeleitet: Der Agent legt je Ingest mit `wiki protokoll` eine eigene Datei in `protokoll/` an, `wiki aufbereiten` führt sie zu `log.md` zusammen. Der Inhalt bleibt vom Agenten geschrieben; abgeleitet ist nur die Sammlung. Grund ist paralleles Arbeiten: Eine gemeinsame Datei, in die jede Session oben eine Zeile setzt, kollidiert bei jedem Merge. `pruefen` meldet ein veraltetes `log.md` (`log-aktuell`).
