## Arbeitsweise

Dieses Repo ist ein **Brain**: nur Fachinhalte, eine kleine Konfiguration (`brain-konfig.json`), ein Launcher (`./brain`) und Skill-Stubs. Den Engine-Code (Werkzeuge, Oberfläche, Schema, Skills) trägt es nicht; er liegt in der **Knowledge Distillery** (der Engine, die viele solcher Brains füllt) in einem eigenen Klon, dessen Ort `.brain/engine.yaml` nennt (rechnerspezifisch, nicht versioniert).

- **Fachinhalte** sind `raw/` (Quellen und Fassungen), `content/` (Wiki-Seiten), `protokoll/` und `.local/` (nur lokal, nicht versioniert). Fachinhalte ändert man im Brain; die Arbeitsregeln unten gelten für sie.
- **Ziel, Perspektive und projektspezifische Anweisungen** stehen auf der Ziel-Seite `content/ziel.md` (Skill `brain-ziel`), nie hier und nie im Schema.
- **Ingestierte Inhalte:** sofort nach `main` bringen, damit die nächste Session von dort weiterarbeitet und nichts doppelt ingestiert. Ein direkter Push auf `main` wird abgelehnt: eigener Branch, eigener Merge Request, sofort mergen, danach das lokale `main` auf `origin/main` ziehen.
- **Externe Quellen** werden nur lokal in `.local/externe-quellen.txt` mit neutralem Namen eingetragen und nur gelesen. Ihre Pfade und Dateinamen gehören nie in Seiten, Log oder Commit-Nachrichten.
- **Zwischenstände** (Auszüge, Entwürfe, Transkriptionen, Zwischenlisten) liegen nur in ignorierten Ordnern des Repos (`.brain/auszuege/`, `.brain/entwurf/`) oder in temporären Verzeichnissen des Systems (`mktemp -d`, `$TMPDIR`). `./brain` sieht nur das Repo, Befehle mit Zwischenständen nutzen daher `.brain/`. Jeder Auftrag an einen Sub-Agenten nennt den Ablageort; fertige Ergebnisse gehören auf Wiki-Seiten oder ins Protokoll.
- **Technische Änderungen** (Werkzeuge, Skills, Schema, neue Quellformate) gehören nicht in dieses Brain, sondern in den Klon der Knowledge Distillery: dort eigener Branch, Ticket, `./brain test` grün, Merge Request nach den Regeln der Engine.

## Wiki-Arbeit

- Werkzeuge nur über `./brain` (`./brain --help`). Fehlt `.brain/engine.yaml`, zuerst `./brain einrichten` ausführen (mit `--engine <pfad>` für eine lokale Engine).
- Abläufe sind Skills. Die Stubs liegen in `.agents/skills/<name>/SKILL.md`, `.claude/skills/<name>` ist je ein Softlink darauf; die vollständige Anleitung samt Hilfsdateien in der Version der Engine gibt `./brain skill <name>` aus. Skills: `brain-ziel` (Ziel-Seite), `brain-ingest`, `brain-query`, `brain-lint`, `brain-arc42` (legt beim ersten Aufruf den Bereich arc42 an), `brain-retro`, `brain-anlegen`, `brain-einrichten` (richtet dieses Brain auf einem Rechner ein, etwa nach einem frischen Klon). Eigene Skills dieses Brains liegen als weitere Ordner daneben.
- Konventionen für Seiten, Belege und Bereiche stehen im Schema der Engine (`./brain schema` gibt es aus), Begriffe der Engine im dortigen `GLOSSARY.md`; Begriffe und Kürzel der Fachdomäne im Wiki, Fachbegriffe im Bereich `fachbegriffe/`, Namen von Systemen und Komponenten auf deren Komponenten-Seiten.
- **Vertrauensstufe, Verfallsdatum, Ablösung:** berechnete und abgeleitete Felder setzt `./brain aufbereiten`; ein Agent setzt `verified`, `status` und `superseded_by` nie (Schema, „Seitenformat“). `stale_after` wird nie erfunden.
