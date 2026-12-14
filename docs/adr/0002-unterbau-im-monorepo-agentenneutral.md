# Unterbau im selben Repo, agentenneutral

Das Repo ist ein Monorepo. Der Unterbau des Wikis liegt in `llm-wiki/`. `wiki-ui/` ist die Oberfläche, die nur liest, was `llm-wiki` erzeugt. `egon/` ist ein eigenständiges Werkzeug für Domain Storytelling und gehört nicht zum Unterbau. Für ein neues Projekt wird das Repo kopiert, die Fachinhalte werden geleert, und ein Init-Ablauf legt das Ziel fest. Verbesserungen fließen vorerst von Hand zurück. Der Unterbau darf keinen bestimmten Agenten und kein bestimmtes Modell voraussetzen (Claude Code, OpenCode und andere). Die Person, die den Ingest ausführt, entscheidet und verantwortet allein, welche Inhalte an welches Modell gehen.

## Considered Options

- **Eigenes Unterbau-Repo als Git-Upstream:** verworfen, weil es vorerst zu viel Aufwand bedeutet. Wir nehmen dafür in Kauf, dass Verbesserungen von Hand zurückgeführt werden.

## Nachtrag: Was Skills direkt aufrufen dürfen

Die Spec sagt, Skills rufen „ausschließlich `./wiki`“ auf. Gemeint ist die **Werkzeuglogik**: Fassungen, Auszüge, Prüfungen, Vergleiche und abgeleitete Seiten laufen nur über `./wiki`, nie über eigene Skripte oder Bibliotheken des Agenten. Daneben dürfen Skills allgemein verfügbare Standardwerkzeuge direkt aufrufen, die jeder Agent ohnehin hat und die keine Wiki-Logik enthalten: `git` (Versionierung: add, commit, push, log) und `date -u` (Zeitmessung für `generated.at`). Sie in `./wiki` zu kapseln, brächte nichts Festlegbares hinzu, bräuchte im Container aber Git-Identität und Zugangsdaten zum Remote.
