# Prüfung durch getrennte Rollen (Vier-Augen-Prinzip)

Beim delegierten Ingest sind Schreiben und Prüfen getrennt: Ein **Schreiber** schreibt und setzt auch Korrekturen aus Prüfschleifen um; ein davon getrennter **Prüfer** liest nur und meldet **Befunde**; der Orchestrator merged erst nach Freigabe des Prüfers. Ein Prüfer, der Befunde selbst verbessert, würde zum Schreiber und damit zum Richter in eigener Sache — deshalb laufen seine Befunde immer über den Schreiber-Kanal zurück, auch bei rückwärtigen Prüfungen bereits gemergter Quellen. Der Orchestrator ist davon nicht ausgenommen: Ändert er den Unterbau selbst, holt er für den eigenen Merge eine unabhängige Prüfung nach, statt den MR selbst zu sichten und zu mergen.

## Considered Options

- **Prüfer korrigiert Befunde selbst:** verworfen — er würde zum Schreiber und prüfte anschließend die eigene Arbeit.
- **Orchestrator schreibt neben den Agenten:** verworfen — mehrere Schreibende kollidieren an gemeinsamen Fachseiten, Indizes und dem Log; der Orchestrator hält sich aus dem Schreiben heraus, während ein Schreiber das Arbeitsverzeichnis auf seinem Branch hält.
