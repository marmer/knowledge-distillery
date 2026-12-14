---
name: brain-ziel
description: Legt im Gespräch mit den Kuratierenden Ziel, Perspektive und Wissensbereiche eines Wikis fest und schreibt sie auf die Ziel-Seite content/ziel.md. Verwenden beim Start eines neuen Wiki-Projekts oder wenn Ziel oder Perspektive sich ändern.
---

# Init (v1)

Version: `brain-ziel/v2`. v2: Skill von altem Namen auf `brain-ziel` umbenannt (#371); Seiten mit dem alten Namen bleiben gültig. Trage sie als `x-brain-skill` in die Ziel-Seite ein.

Lies vorher `./brain schema` (Abschnitt „Ziel-Seite“) und, falls vorhanden, die bestehende `content/ziel.md`. Ist sie schon da, ist Init eine Überarbeitung: Frage nur nach dem, was sich ändern soll, und behalte den Rest.

## Gespräch in Runden

Kläre die Punkte in **Runden**. Eine Runde enthält alle Fragen, die sich jetzt beantworten lassen, ohne Antworten aus derselben Runde vorauszusetzen. Nummeriere die Fragen und gib zu jeder deine Empfehlung. Formuliere so, dass „ja“ die Empfehlung annimmt. Warte dann auf die Antworten.

```
**F1 – Ziel**: Wozu sammelt dieses Wiki Wissen, und was soll am Ende daraus entstehen?
→ Empfehlung: …

**F2 – Perspektive**: Aus welcher Rolle wird gelesen und bewertet?
→ Empfehlung: …
```

Typische Reihenfolge (eine Runde kann mehrere Punkte enthalten):

1. **Ziel**: Zweck des Wikis und das Ergebnis, auf das es hinarbeitet.
2. **Perspektive**: die Rolle, aus der Quellen gelesen werden, und was für sie wichtig ist.
3. **Bereiche**: Empfehlung sind die Vorschläge aus dem Schema (Fachbegriffe, Komponenten, Personen, Prozesse, Use Cases). Je Bereich: übernehmen, weglassen oder ergänzen, und in einem Satz, was dort hineingehört.
4. **Schwerpunkte für den Ingest**: worauf bei jeder Quelle zu achten ist, was ausgelassen werden darf, welche Begriffe oder Kürzel gelten.
5. **Offene Fragen**: was das Wiki beantworten soll, aber noch niemand weiß.

Fakten, die im Repo stehen (vorhandene Quellen, Seiten, Bereiche), schlägst du selbst nach; frage nur nach Entscheidungen. Das Gespräch ist zu Ende, wenn keine Frage mehr offen ist.

## Schreiben erst nach Bestätigung

1. Zeige die vollständige Ziel-Seite als Entwurf und frage: „Soll ich sie so schreiben?“ Schreibe nichts, bevor die Kuratierenden zustimmen. Änderungswünsche einarbeiten und erneut fragen.
2. Schreibe `content/ziel.md` nach dem Schema. Alle projektspezifischen Anweisungen gehören hierher, nie in `AGENTS.md` oder im Schema.
   - **Stand** (`x-brain-ziel-stand`, Schema „Ziel-Seite“): neue Ziel-Seite → `1`. Bei einer Überarbeitung um 1 erhöhen, wenn sich Ziel, Perspektive, Bereiche oder Anweisungen für den Ingest inhaltlich ändern; bei reinen Umformulierungen oder nur geänderten Offenen Fragen gleich lassen. Nenne den Kuratierenden im Entwurf, ob der Stand steigt.
3. `./brain aufbereiten`, dann `./brain pruefen`. Jeden Befund beheben, bis die Ausgabe `[]` ist. Ist der Stand gestiegen, meldet `./brain hinweise` jetzt alle Quellenseiten als `ziel-stand-veraltet`: Das ist gewollt, sie werden beim Lint bzw. per Nach-Ingest gegen das neue Ziel geprüft.
4. **Auf `main` bringen** über einen sofort gemergten Merge Request (ein direkter Push auf `main` wird abgelehnt): eigenen Branch anlegen, `git add content`, Nachricht `Init: Ziel-Seite` (bei Überarbeitung `Init: Ziel-Seite Stand <n>`), Branch pushen, Merge Request anlegen und direkt mergen, danach `main` neu holen.

## Ergebnis melden

Kurz an die Kuratierenden: Ziel, Perspektive und Bereiche in je einer Zeile, der Stand der Ziel-Seite, und dass der Ingest die Ziel-Seite ab jetzt vor jeder Quelle liest.
