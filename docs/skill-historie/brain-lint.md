# Änderungshistorie des Skills brain-lint

Auslagerung aus der Kopfzeile `Version:` von `llm-wiki/skills/brain-lint/SKILL.md` (neueste zuerst). Die Notizen steuern das Verhalten des Agenten nicht mehr; sie liegen außerhalb des Skill-Ordners, weil `./brain skill` jede Hilfsdatei dort mitausgibt. Neue Einträge hier ergänzen, nicht im Skill.

- v15: Ablauf Schritt 1 korrigiert: `./brain pruefen content/<seite>.md` begrenzt nur die Ausgabe auf diese Seiten, der Lauf dauert gleich lang (alle Regeln laufen über das ganze Wiki, Container-Start). Stichprobe: Skriptschritte „kosten keine Tokens“ statt „billig“, weil sie mehrere Minuten dauern.
- v14: Ablauf Schritt 1 nennt die Laufzeit von `./brain pruefen` über das ganze Wiki (mehrere Minuten, keine Zwischenausgabe), den Einzelseiten-Aufruf `./brain pruefen content/<seite>.md` und den Lauf im Hintergrund mit Ausgabedatei unter `.brain/`.
- v13: Skill von altem Namen auf `brain-lint` umbenannt (#371); Seiten mit dem alten Namen bleiben gültig.
- v12: `./brain marken-kennung` erst aufrufen, wenn die Marke wirklich gesetzt wird – die Abfrage allein vergibt und verbrennt die Kennung.
