# Änderungshistorie des Skills brain-ingest

Auslagerung aus der Kopfzeile `Version:` von `llm-wiki/skills/brain-ingest/SKILL.md` (neueste zuerst). Die Notizen steuern das Verhalten des Agenten nicht mehr; sie liegen außerhalb des Skill-Ordners, weil `./brain skill` jede Hilfsdatei dort mitausgibt. Neue Einträge hier ergänzen, nicht im Skill.

- v45: Große Quellen: `./brain auszug --stelle … --ohne-unterstellen` liest nur den eigenen Text einer Stelle (#150).
- v44: Nicht ausgewertete Teile einer Quelle stehen mit Grund im Abschnitt `## Auslassungen` der Quellenseite und im Log, nie stillschweigend (#151). Schema: Typ `thema` und Form von `x-brain-stelle` geklärt.
- v43: Kopfzeile gekürzt: Historie in diese Datei ausgelagert, Aufbauübersicht ergänzt; Ablaufregeln unverändert. Die Sätze am Ende von v38 (Version als `x-brain-skill` eintragen; neue Version gilt erst ab der nächsten Quelle) stehen weiterhin im Skill.
- v42: Engine-Änderungen laufen über Pull Requests (Engine-Repo liegt auf GitHub) (#28).
- v41: Der Durchlauf ohne genannte Quelle listet auch lose Dateien in `raw/` (`./brain fassungen --offen`) und ingestiert sie ohne weitere Freigabe; die Regel zu Handkopien nennt, was gilt (#386).
- v40: Der Auftrag an Extraktions-Agenten nennt den Ablageort für Zwischenstände.
- v39: Das Ziel steht ausdrücklich im Auftrag der Extraktions-Agenten; neue Quellformate werden im Engine-Klon erschlossen (Branch, Ticket, Tests grün, Merge Request, merge, synthetische Fixture), echte Quellen verlassen das Brain-Repo nie (#378).
- v38: Skill von altem Namen auf `brain-ingest` umbenannt (#371); Seiten mit dem alten Namen bleiben gültig. Trage sie als `x-brain-skill` in jede Seite ein, die du schreibst. Eine neue Version dieses Skills gilt erst ab der nächsten Quelle.
- v37: Mündliche Einordnung der Kuratierenden führt der Orchestrator wörtlich in die Aufträge von Extraktion, Schreiber und Prüfer über; der Schreiber hält sie dort fest, wo sie die Lesart einer Aussage steuert oder einen Sachverhalt einordnet (Kuratierenden-Angabe); liegt sie als Datei vor, wird sie als Quelle erfasst statt paraphrasiert (Ticket #358).
- v36: Ein Schreiberlauf behandelt genau **ein Paket** – Quellen aus getrennten Entstehungskontexten bekommen getrennte Läufe mit frischem Kontext, auch wenn der Orchestrator sie im selben Auftrag erhalten hat (Ticket #357).
- v35: `./brain marken-kennung` erst aufrufen, wenn die Marke im selben Lauf tatsächlich gesetzt wird – die Abfrage allein vergibt und verbrennt die Nummer (im Kaum-Paket blieb so eine reservierte W-Kennung unbenutzt).
- v34: Die Belegprüfung (Stufe 2) deckt ausdrücklich auch `description` und Einordnungen ohne Fußnote ab.
- v46: Website-Snapshots enthalten nur den eigentlichen Content – keine Navigation, Footer, Werbung oder Boilerplate (#156).
