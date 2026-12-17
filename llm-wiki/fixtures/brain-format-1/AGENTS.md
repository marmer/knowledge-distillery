## Arbeitsweise

Dieses Repo ist ein **Brain**: nur Fachinhalte, eine kleine Konfiguration (`wiki-konfig.json`), ein Launcher (`./wiki`) und Skill-Stubs. Den Engine-Code (Werkzeuge, Oberfläche, Schema, Skills) trägt es nicht; er liegt in einem eigenen Engine-Klon, dessen Ort `.wiki/engine.yaml` nennt (rechnerspezifisch, nicht versioniert).

- **Fachinhalte** sind `raw/` (Quellen und Fassungen), `content/` (Wiki-Seiten), `protokoll/` und `.local/` (nur lokal, nicht versioniert). Fachinhalte ändert man im Brain; die Arbeitsregeln unten gelten für sie.
- **Ziel, Perspektive und projektspezifische Anweisungen** stehen auf der Ziel-Seite `content/ziel.md` (Skill `init`), nie hier und nie im Schema.
- **Ingestierte Inhalte:** sofort nach `main` bringen, damit die nächste Session von dort weiterarbeitet und nichts doppelt ingestiert. Ein direkter Push auf `main` wird abgelehnt: eigener Branch, eigener Merge Request, sofort mergen, danach das lokale `main` auf `origin/main` ziehen.
- **Externe Quellen** werden nur lokal in `.local/externe-quellen.txt` mit neutralem Namen eingetragen und nur gelesen. Ihre Pfade und Dateinamen gehören nie in Seiten, Log oder Commit-Nachrichten. Website-Snapshots enthalten nur den eigentlichen Content der Seite, nie Werbung, Navigation oder Footer (#156).
- **Technische Änderungen** (Werkzeuge, Skills, Schema, neue Quellformate) gehören nicht in dieses Brain, sondern in den Engine-Klon: dort eigener Branch, Ticket, `./wiki test` grün, Merge Request nach den Regeln der Engine.

## Wiki-Arbeit

- Werkzeuge nur über `./wiki` (`./wiki --help`). Fehlt `.wiki/engine.yaml`, zuerst `./wiki einrichten` ausführen (mit `--engine <pfad>` für eine lokale Engine).
- Abläufe sind Skills. Die Stubs liegen in `.claude/skills/`; die vollständige Anleitung samt Hilfsdateien in der Version der Engine gibt `./wiki skill <name>` aus. Skills: `init` (Ziel-Seite), `ingest`, `query`, `wiki-lint`, `wiki-arc42` (legt beim ersten Aufruf den Bereich arc42 an), `wiki-retro`, `wiki-anlegen`. Eigene Skills dieses Brains liegen als weitere Ordner daneben.
- Konventionen für Seiten, Belege und Bereiche stehen im Schema der Engine (`llm-wiki/SCHEMA.md` im Engine-Klon), Begriffe der Engine im dortigen `GLOSSARY.md`; Begriffe und Kürzel der Fachdomäne im Wiki, Fachbegriffe im Bereich `fachbegriffe/`, Namen von Systemen und Komponenten auf deren Komponenten-Seiten.
- **Vertrauensstufe, Verfallsdatum, Ablösung:** berechnete und abgeleitete Felder setzt `./wiki aufbereiten`; ein Agent setzt `verified`, `status` und `superseded_by` nie (Schema, „Seitenformat“). `stale_after` wird nie erfunden.
