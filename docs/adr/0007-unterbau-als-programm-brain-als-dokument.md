# Unterbau als Programm, Wiki als Dokument (löst ADR 0002 ab)

Dieser ADR löst die Entscheidung „Unterbau im selben Repo“ aus ADR 0002 ab; ADR 0002 bleibt unverändert als Verlauf stehen. Der Teil zur Agentenneutralität aus ADR 0002 gilt weiter. Dieser ADR gilt nur im Engine-Repo.

## Kontext

Unterbau und **Fachinhalte** liegen in einem Repo. Neue Wikis entstehen durch Kopieren, Verbesserungen fließen von Hand zurück, bestehende Wikis ziehen sie nicht nach. Der Unterbau kann sich nicht ohne Inhalte im Weg weiterentwickeln, und die Oberfläche zeigt genau einen Inhaltsordner. Gesucht ist ein Weg, bei dem alles zusammenlauffähig bleibt und Updates kontrolliert möglich sind.

## Entscheidung

Der Unterbau wird zum **Programm**, jedes Wiki zum **Dokument** (Word-Modell). Es gibt zwei Arten von Repos:

- **Engine-Repo:** Engine, Oberfläche, Skills, Vorlage, Tests, ADRs, technisches Glossar, synthetische Fixtures und Beispiel-Instanzen. Seine Wurzel ist selbst kein Brain.
- **Brain-Repo** je Wissensbasis: nur Fachinhalte, eine kleine Konfiguration, ein winziger Launcher und Skill-Stubs, kein Engine-Code.

Der einzige Vertrag zwischen beiden ist die **Format-Version** des Brains.

- **Versionsfenster von zwei:** Die Engine liest und migriert Brains im aktuellen und im vorherigen Format, schreibt aber nur im aktuellen. Schreibende Befehle auf einem Brain im alten Format melden „bitte migrieren“; außerhalb des Fensters lehnt die Engine mit Begründung ab.
- **Ausdrückliche Migration:** Ein Brain wird nie automatisch gehoben. Die **Migration** läuft nur auf Anforderung und erzeugt genau einen normalen Commit im Brain-Repo. Jede Format-Änderung wird nur zusammen mit Migration und Test eingeführt. Wer auf einem alten Format bleiben will, nutzt eine ältere Engine-Version.
- **Stubs statt Kopien:** Das Brain trägt nur Stubs der Skills (Name, Beschreibung, Verweis); die Anleitung samt Hilfsdateien kommt in der Version der laufenden Engine. So laufen Anleitung und Werkzeug nicht auseinander.
- **Isolation als Standard:** Mehrere Brains stehen in einer **Registry**. Brains sind standardmäßig voneinander isoliert; gemeinsame Suche oder Abfrage erlaubt nur eine ausdrückliche Gruppe, und die Regel gilt an genau einer Stelle.

## Considered Options

- **Engine als Submodul im Brain-Repo:** verworfen. Es bindet jedes Brain an einen Engine-Stand, macht Updates zu Submodul-Pflege und bringt Engine-Code in das Brain zurück, das nur Fachinhalte enthalten soll.
- **Pin der Engine-Version im Brain:** verworfen. Ein Pin erzwingt je Brain eine Versionspflege und lässt Brains auf alten Engines verharren. Das Versionsfenster mit ausdrücklicher Migration lässt die Kuratierenden den Zeitpunkt des Upgrades bewusst wählen, ohne dass das Brain eine Engine-Version festschreibt.
- **Monorepo beibehalten (ADR 0002):** abgelöst. Es verhindert die unabhängige Weiterentwicklung und das Nachziehen von Verbesserungen in bestehenden Wikis.
