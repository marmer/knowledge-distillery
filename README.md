# Knowledge Distillery

[![Lizenz: Apache-2.0](https://img.shields.io/github/license/marmer/knowledge-distillery)](LICENSE) [![CI](https://github.com/marmer/knowledge-distillery/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/marmer/knowledge-distillery/actions/workflows/ci.yml?query=branch%3Amain) [![CodeQL JS/TS](https://img.shields.io/github/check-runs/marmer/knowledge-distillery/main?nameFilter=security%20%2F%20codeql%20%28javascript-typescript%29&label=CodeQL%20JS%2FTS)](https://github.com/marmer/knowledge-distillery/security/code-scanning) [![CodeQL Python](https://img.shields.io/github/check-runs/marmer/knowledge-distillery/main?nameFilter=security%20%2F%20codeql%20%28python%29&label=CodeQL%20Python)](https://github.com/marmer/knowledge-distillery/security/code-scanning) [![CodeQL Actions](https://img.shields.io/github/check-runs/marmer/knowledge-distillery/main?nameFilter=security%20%2F%20codeql%20%28actions%29&label=CodeQL%20Actions)](https://github.com/marmer/knowledge-distillery/security/code-scanning) [![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/marmer/knowledge-distillery/badge)](https://scorecard.dev/viewer/?uri=github.com/marmer/knowledge-distillery) [![Trivy Dateisystem](https://img.shields.io/github/check-runs/marmer/knowledge-distillery/main?nameFilter=image-scan%20%2F%20dateisystem%20%28Trivy%2C%20Lockfile-SBOM%29&label=Trivy%20Dateisystem%20%2B%20SBOM)](https://github.com/marmer/knowledge-distillery/actions/workflows/ci.yml?query=branch%3Amain) [![Image-Scan llm-wiki](https://img.shields.io/github/check-runs/marmer/knowledge-distillery/main?nameFilter=image-scan%20%2F%20image%20%28llm-wiki%29&label=Image-Scan%20%2B%20SBOM%20llm-wiki)](https://github.com/marmer/knowledge-distillery/actions/workflows/ci.yml?query=branch%3Amain) [![Image-Scan brain-ui](https://img.shields.io/github/check-runs/marmer/knowledge-distillery/main?nameFilter=image-scan%20%2F%20image%20%28brain-ui%29&label=Image-Scan%20%2B%20SBOM%20brain-ui)](https://github.com/marmer/knowledge-distillery/actions/workflows/ci.yml?query=branch%3Amain) [![SonarCloud Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=marmer_knowledge-distillery&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=marmer_knowledge-distillery) [![SonarCloud Coverage](https://sonarcloud.io/api/project_badges/measure?project=marmer_knowledge-distillery&metric=coverage)](https://sonarcloud.io/summary/new_code?id=marmer_knowledge-distillery) [![SonarCloud Wartbarkeit](https://sonarcloud.io/api/project_badges/measure?project=marmer_knowledge-distillery&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=marmer_knowledge-distillery) [![SonarCloud Sicherheit](https://sonarcloud.io/api/project_badges/measure?project=marmer_knowledge-distillery&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=marmer_knowledge-distillery) [![SonarCloud Zuverlässigkeit](https://sonarcloud.io/api/project_badges/measure?project=marmer_knowledge-distillery&metric=reliability_rating)](https://sonarcloud.io/summary/new_code?id=marmer_knowledge-distillery) [![SonarCloud Duplikate](https://sonarcloud.io/api/project_badges/measure?project=marmer_knowledge-distillery&metric=duplicated_lines_density)](https://sonarcloud.io/summary/new_code?id=marmer_knowledge-distillery) [![Veröffentlichung](https://github.com/marmer/knowledge-distillery/actions/workflows/publish.yml/badge.svg?branch=main)](https://github.com/marmer/knowledge-distillery/actions/workflows/publish.yml?query=branch%3Amain) [![GHCR llm-wiki](https://img.shields.io/badge/GHCR-llm--wiki-2496ED?logo=docker)](https://github.com/marmer/knowledge-distillery/pkgs/container/knowledge-distillery%2Fllm-wiki) [![GHCR brain-ui](https://img.shields.io/badge/GHCR-brain--ui-2496ED?logo=docker)](https://github.com/marmer/knowledge-distillery/pkgs/container/knowledge-distillery%2Fbrain-ui) [![Repo](https://img.shields.io/badge/GitHub-marmer%2Fknowledge--distillery-blue?logo=github)](https://github.com/marmer/knowledge-distillery)

<!-- Badges: jedes Ticket pflegt seine eigenen Badges in dieser Zeile. CodeQL und Image-Scan laufen auf main über ci.yml (workflow_call) und erscheinen deshalb als Check-Runs des Commits, nicht als eigene Workflow-Läufe; die Badges lesen diese Check-Runs (shields.io check-runs, Namen wie in ci.yml: Aufrufer / Job; der Filter vergleicht den ganzen Namen). Der Image-Scan hat drei Jobs mit je einem Badge (Dateisystem, beide Images); der Link führt zu den CI-Läufen auf main, deren Zusammenfassung die SBOM-Artefakte enthält. Die Veröffentlichungs-Badges (Ticket #31): der Status-Badge liest den Lauf des publish.yml-Workflows auf main; die beiden GHCR-Badges verlinken die Package-Seiten, auf denen Version und Größe der Images stehen. Dynamische Größen- oder Versions-Badges fehlen bewusst: shields.io hat keine GHCR-Anbindung und die GitHub-Packages-API verlangt auch für öffentliche Pakete ein Token (ADR 0010, Ergänzung Ticket #31). -->

Die Knowledge Distillery ist die Engine für Wikis, die ein Agent aus Quellen aufbaut und pflegt: Sinnbildlich füllt sie viele kleine Gehirne, die **Brains**. Dieses Repo enthält nur den Unterbau (Werkzeuge, Oberfläche, Skills, Vorlage, Tests, Beispiel-Instanz) und keine Fachinhalte; jede Wissensbasis liegt in einem eigenen Brain-Repo (ADR 0007). Der Unterbau trägt ein Wiki, das ein Agent aus Quellen aufbaut und pflegt (Muster „LLM-Wiki“ nach Karpathy, Seitenformat OKF 0.3, ADR 0001). Die Kuratierenden legen Quellen ab und entscheiden; der Agent liest sie, schreibt belegte Wiki-Seiten und hält das Wiki gesund. Wozu ein Wiki Wissen sammelt und aus welcher Perspektive, steht nicht hier, sondern auf der Ziel-Seite `content/ziel.md` des jeweiligen Brains (angelegt mit dem Skill `brain-ziel`; ein Beispiel: [`beispiele/leitstand-sued/content/ziel.md`](beispiele/leitstand-sued/content/ziel.md)).

Hintergrund: [`docs/research/`](docs/research/), Entscheidungen: [`docs/adr/`](docs/adr/), Begriffe: [`GLOSSARY.md`](GLOSSARY.md).

## So entsteht eine Seite

```mermaid
flowchart LR
    Q[Quelle<br>raw/ oder extern] -->|./brain fassungen| F[Fassung<br>raw/fassungen/]
    F -->|./brain auszug| A[Auszug mit<br>Stellenmarken]
    A -->|Agent, Skill ingest| S[Seiten mit Belegen<br>content/]
    S -->|./brain pruefen<br>./brain aufbereiten| P[geprüft, Indizes<br>und Prüfkorb]
    P --> O[Wiki-Oberfläche]
```

Jede Aussage einer Seite belegt eine bestimmte Fassung und Stelle. Ändert sich eine Quelle, entsteht eine neue Fassung; ältere bleiben erhalten (ADR 0003).

## Aufbau

```text
brain                Startskript der Werkzeuge; alles läuft im Container
beispiele/           synthetische Beispiel-Instanz eines Brains (leitstand-sued) mit Anleitung
llm-wiki/
├── SCHEMA.md        Konventionen für Seiten, Belege, Marken und Bereiche
├── skills/          Abläufe für den Agenten (verlinkt in .agents/skills/ und .claude/skills/)
├── src/             Werkzeuge (TypeScript): befehle/, auszug/, pruefen/, hinweise/, wiki/, quellen/
├── test/            Tests der Werkzeuge
└── vorlage/         AGENTS.md für neu angelegte Wikis
brain-ui/             Wiki-Oberfläche (Quartz im Container)
startBrainUI.sh       startet die Oberfläche
tests/               Tests der Oberfläche (pytest)
docs/adr/, docs/research/, GLOSSARY.md
```

Dieses Repo hat keine Fachinhalte und ist selbst kein Brain. Ein Brain-Repo trägt `raw/` (Quellen und Fassungen, Binärdateien per Git LFS), `content/` (Markdown-Seiten mit Frontmatter), `protokoll/` und lokal `.local/`; ein neues Brain legt `./brain anlegen` an, ohne Engine-Code zu kopieren (Konfiguration, Gerüst, Skill-Stubs, Launcher, Vorlage-AGENTS.md). Die Befehle unten arbeiten auf der Wurzel des Brains (Launcher des Brain-Repos setzt `BRAIN_WURZEL`); nur `typecheck`, `stil` und `test` betreffen die Engine selbst und brauchen kein Brain.

Das aktuelle **Format** ist 2 (`brain-konfig.json`, Felder `x-brain-…`, Launcher `./brain`, Skills `brain-*`). Die Engine liest auch Brains im Format 1 (Oberfläche, `pruefen`), schreibt aber nur im Format 2: Schreibende Befehle melden dort „bitte migrieren“. `./brain migrieren` hebt ein Brain ausdrücklich auf Format 2 und erzeugt genau einen Commit im Brain-Repo (sauberer Arbeitsbaum nötig, nie automatisch). Trägt das Brain noch den alten Launcher `./wiki`, ruft man die Engine direkt auf: `BRAIN_WURZEL=<brain> <engine>/brain migrieren`. Das Schema der Engine gibt `./brain schema` aus.

## Für Kuratierende

### Voraussetzungen

- Docker (die Werkzeuge und die Oberfläche laufen im Container; Node ist nicht nötig)
- Git mit Git LFS
- ein Agent, der Skills liest, z. B. Claude Code oder OpenCode

### Oberfläche

```sh
./startBrainUI.sh
```

Das Skript startet ohne Argument das Portal (siehe unten), in dem auch die Beispiel-Instanz `beispiele/leitstand-sued` steht. Für ein eigenes Brain: `./startBrainUI.sh start <name>` (Portal plus Start dieses Brains, siehe unten). Änderungen in `content/` erscheinen ohne Neustart. Die Oberfläche zeigt je Seite `type`, `status`, `generated` und `verified` an.

#### Oberfläche eines Brains aus der Registry

Die **Registry** führt die Brains dieses Rechners: `$XDG_CONFIG_HOME/brain-engine/registry.json` (sonst `~/.config/brain-engine/registry.json`; für alle Engine-Klone auf dem Rechner gemeinsam; anderer Ort über `BRAIN_REGISTRY`; ADR 0008), Form `{"version": 1, "brains": [{"name": "kunde-a", "wurzel": "/absoluter/pfad", "gruppe": "kunden"}]}` (`gruppe` optional, `version` ab ADR 0008). Brains sind standardmäßig isoliert; nur Brains derselben Gruppe dürfen gemeinsam durchsucht oder abgefragt werden (`darfGemeinsam` in `llm-wiki/src/registry.ts`, die einzige Stelle der Regel).

```sh
./startBrainUI.sh start kunde-a
```

Der Start mischt den Engine-Standard mit dem Abschnitt `oberflaeche` der `brain-konfig.json` des Brains (`titel`, `port`, optional `wsPort`, `styling` als Überschreibung der Quartz-Konfiguration, optional `startFristSekunden` als **Startfrist** des Portals in Sekunden; Standard: Name als Titel, Port 39080, Startfrist 120 s) und zeigt `content/` dieses Brains nur lesend. `./brain ui <name>` gibt den Plan aus (JSON, mit `--env` als Shell-Zuweisungen) und schreibt die Quartz-Konfiguration nach `.brain/ui/<name>/`. Je Brain läuft ein eigenes Compose-Projekt (`brain-ui-<name>`), mit verschiedenen Ports starten mehrere Brains parallel.

Das **Portal** startet `./startBrainUI.sh` ohne Argument als ein Container (Port 39000, nur lokal): Er veröffentlicht die in der Registry vergebenen **Brain-Ports** einzeln (Beispiel-Instanz 39001 als feste Karte) und hängt die Brain-Repos schreibgeschützt ein. Ändert sich der Plan (neues Brain, neuer Port), erzeugt der Start den Container neu; ein von einem fremden Programm belegter Brain-Port bricht den Start ab, ohne auszuweichen. Die Seite zeigt je Brain Titel, Name und Port; Brains außerhalb des Versionsfensters oder ohne Brain-Port erscheinen mit Hinweis statt Link. Meldet ein Brain nicht innerhalb seiner **Startfrist** (Standard 120 s, pro Brain über `oberflaeche.startFristSekunden` in der `brain-konfig.json` anhebbar — große Brains brauchen mehr, weil Quartz 5 serverseitig baut) die Bereitschaft, beendet der Supervisor den Start und meldet das Brain als abgestürzt. `./brain portal` erzeugt die Seite nach `.brain/portal/` und gibt den Container-Plan aus. `./startBrainUI.sh --dauerhaft` startet das Portal mit `--restart unless-stopped` (Docker startet es beim Systemstart selbst); Brains mit `autostart` in der Registry (Schalter in den Einstellungen des Brains im Portal) starten mit dem Portal. `./startBrainUI.sh stop [name]` stoppt ein Brain oder alle, das Portal bleibt. Gemeinsame Suche über Brains gehört nicht dazu.

**Endabnahme des Portals mit echtem Docker:** `tests/abnahme-portal.sh` (von Hand oder durch einen Agenten, nicht Teil von `./brain test`) fährt Portal, Start und Stopp eines Brains in einem Wegwerf-Aufbau durch: eigener mktemp-Ordner mit eigener Registry (`BRAIN_REGISTRY`), Kopie der Beispiel-Instanz als Brain auf freiem Port, eigener Container (`BRAIN_PORTAL_CONTAINER`, Standard `brain-portal`) auf freiem Portal-Port (`BRAIN_PORTAL_WUNSCH`), eigener Port der Beispiel-Instanz (`BRAIN_PORTAL_BEISPIELPORT`, Standard 39001) und eigener Ausgabeort der Portal-Dateien (`BRAIN_PORTAL_ORDNER`, Standard `.brain/portal` im Klon). Die echte Registry und der echte Container bleiben unberührt; am Ende meldet das Skript ihre Nachprüfung (md5 der Registry, fremde Container). Je Schritt steht OK oder FEHLER, der Exit-Code ist bei einem Fehler ungleich 0. Alle Ports wählt es frei und nie aus 39000 bis 39002, ein laufendes echtes Portal stört nicht.

#### Neustart nach Änderung an der Konfiguration

`brain-ui/quartz.config.yaml` ist als einzelne Datei in den Container eingehängt. Ein solcher Bind-Mount hängt an der Inode der Datei. Viele Editoren speichern, indem sie eine neue Datei schreiben und umbenennen; die neue Datei hat eine neue Inode, und der Container sieht weiter die alte Fassung. Nach jeder Änderung an der Konfiguration deshalb den Container neu erzeugen:

```sh
docker compose -f brain-ui/compose.yaml up --force-recreate
```

#### Bedarfsorientierte Transformer in der Engine-Default-Konfiguration

`brain-ui/quartz.config.yaml` schaltet teure Quartz-Transformer und Indizes nach dem tatsächlichen Bedarf ab (Spec #189 Hebel 4, Ticket #188; Recherche: `.scratch/quartz5-performance.md` Abschnitt 3). Bedarf geprüft gegen das Brain `global-knowledge` (1837 Seiten, Stand 2026-12-19):

- **Syntax-Highlighting bleibt an**: Code kommt im Wiki vor (Inline-Code in 378 Dateien; Codeblöcke sind jederzeit erwartbar).
- **LaTeX (KaTeX) ist aus**: keine Formeln im Wiki — die einzigen `$`-Paare sind Währungsbeträge und `$$.Task.Token` in Inline-Code, keine Mathematik.
- **RSS und Sitemap sind aus** (`contentIndex.enableRSS/enableSiteMap: false`): das Wiki läuft lokal auf `localhost`, kein Konsument liest `rss.xml`/`sitemap.xml`.

Per Brain lassen sich `configuration`-Werte weiterhin über `oberflaeche.styling` in der `brain-konfig.json` überschreiben (z. B. `contentIndex: {enableRSS: true}`); Plugin-Einträge (an/aus) kommen nur aus der Engine-Default-Datei. Build-Zeit-Evidence (Kaltstart global-knowledge) steht im PR-Body des Tickets.

### Mit dem Agenten arbeiten

Die Abläufe sind Skills; man ruft sie im Agenten beim Namen auf (z. B. „Ingest starten“ oder `/brain-ingest`).

| Skill | Wann |
|---|---|
| `brain-ziel` | Beim Start eines Wikis oder wenn sich Ziel und Perspektive ändern: schreibt die Ziel-Seite `content/ziel.md`. |
| `brain-ingest` | Wenn neue oder geänderte Quellen vorliegen: schreibt Quellen- und Fachseiten mit Belegen, prüft und committet. |
| `brain-query` | Wenn man etwas aus dem Wiki wissen will; gute Antworten lassen sich als Antwortseite ablegen. |
| `brain-lint` | Nach größeren Paketen oder vor einer Abnahme: Gesundheitsprüfung mit Skript und Agent. |
| `brain-arc42` | Wenn ein arc42-Kapitel aufgebaut oder beurteilt werden soll: schreibt Kapitelseiten mit Belegen und hält das Deckungsurteil im Kapitel fest. |
| `brain-retro` | Am Ende jedes Ingests (läuft aus `brain-ingest` heraus): Rückschau auf Qualität, Laufzeit, Stabilität und Tokens. |
| `brain-anlegen` | Für ein neues Projekt: legt mit `./brain anlegen` ein leeres Wiki an einem anderen Ort an. |
| `brain-einrichten` | Für ein vorhandenes Brain (frischer Klon, Engine-Wechsel): bindet es mit `./brain einrichten` an die Engine an, trägt es in die Registry ein und prüft es. |

Ein Ingest läuft je Quelle so ab (Einzelheiten im Skill `brain-ingest`):

```text
ingest
  ./brain fassungen --extern --bekannte bekannte Quellen auf Änderungen prüfen (legt nur neue Fassungen geänderter Quellen an)
  ./brain fassungen --extern --offen    noch nicht erfasste Dateien (legt nichts an)
  ./brain fassungen --extern <auswahl>  neu | geändert | unverändert | doppelt | unlesbar | zugeordnet | kopie-abweichend
  für jede neue oder geänderte Quelle, nacheinander
    content/ziel.md lesen
    ./brain auszug <fassung>        bei geänderter Quelle: ./brain vergleich <quelle>
    Quellenseite und Fachseiten schreiben, jede Aussage mit Beleg
    ./brain pruefen <seite>         und Agent prüft: trägt die Stelle die Aussage?
    ./brain aufbereiten; ./brain pruefen  bis die Ausgabe [] ist
    Log ergänzen, committen („Ingest: <quelle>“), per sofort gemergtem Merge-/Pull-Request auf main
  Retro (brain-retro)
```

### Quellen ablegen

- **Nur über das Register:** Quellen nicht nach `raw/` kopieren, sondern ihren Ordner (oder die Datei) in `.local/externe-quellen.txt` eintragen (eine Zeile `<name> <absoluter Pfad>`, Format in `llm-wiki/SCHEMA.md`, „Externe Quellen“). Der Name ist neutral und wird zur Kennung der Quelle. Originale werden nur gelesen.
- **Auswahl:** `./brain fassungen --extern <name>/<relativer Pfad>` übernimmt nur die gewählten Dateien als Fassung (auch `<name>/<unterordner>` oder `<name>`); ohne Auswahl jede Datei aller eingetragenen Ordner. Welche Dateien noch nicht erfasst sind, zeigt `./brain fassungen --extern --offen` (legt nichts an). Ob sich Originale schon ingestierter Quellen geändert haben, prüft `./brain fassungen --extern --bekannte` (alle bekannten Quellen, keine neuen Dateien) oder `./brain fassungen --extern quelle:<id>` (eine Quelle). Pfade und Dateinamen externer Quellen gehören nie in Seiten, Log oder Commit-Nachrichten.
- **Sprechende Kennung:** Statt `<name>`, `<name>-2` kann eine neue Quelle bei der Auswahl eine eigene Kennung bekommen: `./brain fassungen --extern <name>/<relativer Pfad> --kennung workshop-termine` (genau eine Datei, optional). Die Kennung nennt das Thema, nie Pfad oder Dateiname; `./brain pruefen` meldet Kennungen, die so aussehen.
- **Rechnerwechsel:** Das Quellenregister (`raw/quellenregister.json`) reist mit dem Klon, `.local/externe-quellen.txt` nicht. Auf dem neuen Rechner die Ordner mit **denselben Namen** wie bisher in `.local/externe-quellen.txt` eintragen (nur die Pfade unterscheiden sich) und `./brain fassungen --extern --nur-zuordnen` ausführen. Fehlt ein Name, meldet `./brain hinweise` ihn als `herkunft-nicht-aufloesbar`; bis dahin bleibt die Änderungserkennung für diese Quelle still außer Kraft. Pfade und Dateinamen gehören weiter nie in einen Commit.
- **Synchronisierte Cloud-Ordner** (z. B. OneDrive): Dateien, die nur in der Cloud liegen, meldet `./brain fassungen --extern` als `unlesbar`. Den Ordner deshalb auf „Immer auf diesem Gerät behalten“ stellen und erneut prüfen.
- Lesbar sind `.md`, `.txt`, `.puml`, `.docx`, `.doc`, `.xlsx`, `.pdf`, `.pptx`, `.msg` und Fotos (`.jpg`, `.jpeg`, `.png`, `.jfif`, vom Agenten transkribiert). `.ppt` und `.heic` vorher in `.pptx` bzw. `.jpg` umwandeln.

### Prüfen und entscheiden

- **Prüfkorb** ([`content/pruefkorb.md`](content/pruefkorb.md)): sammelt alle offenen Marken. `[!widerspruch]` heißt, Quellen sagen Unvereinbares; `[!unbelegt]` heißt, eine wichtige Aussage ließ sich nicht belegen. Der Agent entscheidet nie selbst. Die Kuratierenden entscheiden, der Agent setzt das auf ihre Anweisung um und hält die Begründung im Commit fest (`llm-wiki/SCHEMA.md`, „Marke auflösen“).
- **Geprüft markieren:** Wer eine Seite inhaltlich geprüft hat, trägt sich im Frontmatter ein. Ein Agent setzt `verified` nie.

  ```yaml
  verified:
    - by: human:<kürzel>
      at: 2026-01-31T09:00:00Z   # Zeitpunkt der Prüfung, UTC
  ```

  Schreibt der Agent die Seite später neu, entfällt der Eintrag (er bleibt in der Git-Historie). `status` (`draft`, `stable`, `deprecated`) setzen ebenfalls nur die Kuratierenden.
- **Retro** ([`content/retro/`](content/retro/)): je Ingest eine Retro-Seite mit Messwerten, Auffälligkeiten, umgesetzten Verbesserungen und offenen Vorschlägen. Über die offenen Vorschläge entscheiden die Kuratierenden.
- **Log** ([`content/log.md`](content/log.md)): was wann ingestiert und geprüft wurde; abgeleitet aus den Einträgen in `protokoll/`.

### Arbeitsweise

Im Brain-Repo kommen ingestierte Inhalte (`raw/`, `content/`) sofort auf `main`, damit die nächste Session dort weitermacht und nichts doppelt ingestiert. Erlaubt der Server keinen direkten Push, über einen sofort gemergten Merge bzw. Pull Request (je nach Server des Brain-Repos). Änderungen an der Knowledge Distillery laufen über einen Pull Request auf GitHub (ein Ticket, ein Branch, `./brain test` grün, `ci-ok` grün, Auto-Merge). Regeln für den Agenten: `AGENTS.md` (dieses Repo) und `llm-wiki/vorlage/AGENTS.md` (Brain-Repos).

### Parallele Arbeit zusammenführen

Mehrere Sessions können gleichzeitig ingestieren, etwa je Kapitel oder je Quelle. Jede legt für ihr Protokoll eine eigene Datei an (`./brain protokoll`), `content/log.md` entsteht erst aus allen Einträgen. Nach dem Zusammenführen der Branches:

1. `git merge` der anderen Arbeit. Konflikte entstehen nur in abgeleiteten Dateien (`index.md`, `content/pruefkorb.md`, `content/log.md`) und in `raw/markenregister.json`: eine Seite nehmen, der nächste Schritt erzeugt sie neu.
2. `./brain aufbereiten`: erzeugt Indizes, Prüfkorb und `log.md` aus den Einträgen neu.
3. `./brain pruefen`: Meldet `marken-kennung`, dass eine Kennung doppelt vergeben ist (beide Sessions nahmen etwa `W-7`), mit `./brain marken-umbenennen W-7 content/<ordner>/<seite>.md` der anderen Seite eine neue Kennung geben (die Verweise nur auf dieser Seite werden angepasst; steht dieselbe Kennung auf mehreren Seiten, ist jede Seite einzeln umzubenennen), dann erneut `./brain aufbereiten` und `./brain pruefen`, bis die Ausgabe `[]` ist.
4. Committen.

## Für Entwickler

### Befehle

Alle Werkzeuge laufen über `./brain` im Container; beim ersten Aufruf wird das Image gebaut (`./brain --help`).

| Befehl | Zweck |
|---|---|
| `./brain fassungen [--extern [--nur-zuordnen \| --offen \| --bekannte] [<auswahl>… [--kennung <kennung>]]] [--ablage <referenz\|kopie\|inhalt>]` | Quellen prüfen: `neu`, `geändert`, `unverändert`, `doppelt` (JSON); mit `--extern` auch externe Quellen (nur lesbar eingehängt) und Zuordnung bestehender Quellen zu ihrem Original (`zugeordnet`, `kopie-abweichend`); `--nur-zuordnen` erfasst nichts Neues; `--offen` listet nur die noch nicht erfassten externen Dateien; `--bekannte` prüft alle Quellen mit bekannter Herkunft auf Änderungen (`unverändert`, `geändert` mit neuer Fassung, `unlesbar`) und legt nichts Neues an; `<auswahl>` (`<name>`, `<name>/<relativer Pfad>`, `quelle:<id>` oder `extern:…`) beschränkt auf diese externen Dateien und liest `raw/` nicht; `--kennung <kennung>` benennt die eine gewählte Datei, wenn sie eine neue Quelle wird (neutral, kein Pfad oder Dateiname; `pruefen` meldet `kennung-pfad`); `--ablage <modus>` wählt die Ablage neuer Fassungen für diesen Lauf (`referenz`: keine Bytes in `raw/`, nur Prüfsumme + Pointer auf das externe Original; `kopie`: Bytes nach `raw/fassungen/`; `inhalt`: nur extrahierter Inhalt in `raw/`; Default: `referenz` bei `--extern`, sonst `kopie`; pro Eintrag `ablage:<modus>` in `.local/externe-quellen.txt`) |
| `./brain auszug <fassung>` | Markdown-Auszug mit Stellenmarken erzeugen; `--stellen` listet die Stellen mit Größe, `--stelle <stelle>` liefert eine Stelle samt Unterstellen (mit `--ohne-unterstellen` nur ihren eigenen Text); Word: trägt das Dokument eigene Überschriftennummern, steht diese Nummer in der Stelle; Excel: Stelle `Blatt <Name>`, große Blätter als `Blatt <Name>, Zeilen <a>–<b>` (Grenze: Ziel-Seite, `x-brain-excel-zeilen`, Standard 50) |
| `./brain transkription <fassung> <datei>` | Transkription eines Bildes neben der Fassung ablegen |
| `./brain vergleich <quelle>` bzw. `<alte-fassung> <neue-fassung>` | Unterschied zweier Fassungen (JSON) und betroffene Seiten |
| `./brain pruefen [seiten… \| --geaendert]` | Seiten prüfen (u. a. Belege und Belegabdeckung `beleg-fehlt`, Verweise, Kennungen der Marken `marken-kennung`, Vermerk des Ziel-Stands `ziel-stand-vermerk`), mit `--geaendert` nur die seit dem letzten Commit geänderten Seiten; keine Befunde → Ausgabe `[]`, Exit-Code 0; ganzes Wiki: mehrere Minuten ohne Zwischenausgabe, für einzelne Seiten `./brain pruefen content/<seite>.md` |
| `./brain marken-kennung <widerspruch\|unbelegt>` | nächste freie Kennung für eine Marke (`W-<nr>` bzw. `U-<nr>`) ausgeben und im Markenregister `raw/markenregister.json` festhalten; Nummern werden nie doppelt vergeben oder nach dem Auflösen einer Marke wiederverwendet |
| `./brain marken-umbenennen <kennung> <seite>` | nach einem Merge mit doppelt vergebener Kennung: die Marke auf der Seite bekommt eine neue freie Kennung, die alte wird auf der Seite überall ersetzt (JSON: `alt`, `neu`, `seite`); danach `aufbereiten` |
| `./brain protokoll <text…>` | eigenen Protokolleintrag `protokoll/<zeit>-<kürzel>.md` anlegen (gibt den Pfad aus); `aufbereiten` führt alle Einträge zu `content/log.md` zusammen, `pruefen` meldet ein veraltetes Log (`log-aktuell`) |
| `./brain hinweise [seiten… \| --geaendert]` | Hinweise für den Lint (verwaiste Seiten, veraltete Antwortseiten, Quellen mit unbekannter Herkunft, Namen im Register ohne Eintrag auf diesem Rechner `herkunft-nicht-aufloesbar`, Quellenseiten mit veraltetem Ziel-Stand `ziel-stand-veraltet`); Exit-Code immer 0 |
| `./brain aufbereiten` | `index.md` je Ordner, `pruefkorb.md` und `log.md` (aus `protokoll/`) erzeugen; ein Bereich mit mehr Einträgen als die Grenze (Ziel-Seite, `x-brain-index-grenze`, Standard 100) bekommt Unter-Indizes `index-<von>-<bis>/index.md` |
| `./brain kennzahlen` | Messwerte für die Retro (JSON), u. a. Belegabdeckung und Navigation (größter Index gegen die Grenze, Anzahl Unter-Indizes) |
| `./brain suche <begriffe> [--max <n>]` | einfache Volltextsuche über `content/` (JSON): Seitenpfad, Titel, Gewicht und Textstelle je Treffer; alle Begriffe müssen vorkommen, Titel vor Beschreibung vor Text, unabhängig von Groß-/Kleinschreibung und Umlauten; ohne Treffer Exit-Code 0, leere Anfrage Exit-Code 2 |
| `./brain anlegen <zielpfad> [--engine-quelle <url>]` | neues Brain anlegen (Layout des aktuellen Formats, kein Engine-Code, kein arc42); danach `./brain einrichten` im Brain |
| `./brain typecheck [<pfad>]` | TypeScript des Unterbaus mit `tsc` prüfen (ohne Ausgabe, kein Build); Typfehler mit Datei und Zeile, Exit-Code ≠ 0; `<pfad>`: stattdessen diese Dateien |
| `./brain stil [<pfad>…] [--korrigieren]` | Lint und Formatierung prüfen: TypeScript und JSON mit Biome, Python-Tests mit ruff; Verstöße mit Datei und Zeile, Exit-Code ≠ 0; ändert ohne `--korrigieren` nichts; `content/` und `raw/` nie |
| `./brain test [--coverage]` | Typecheck, Stil, dann Testsuite der Werkzeuge; `--coverage` schreibt zusätzlich lcov nach `.brain/coverage/node/lcov.info` |

### Architektur

```text
./brain <befehl>                  Rechner: baut das Image bei Bedarf, hängt das Repo unter
  docker run llm-wiki-werkzeug   demselben Pfad ein (externe Quellen nur lesbar)
    llm-wiki/src/cli.ts          verteilt auf src/befehle/<befehl>.ts
      auszug  → src/auszug/adapter.ts        ein Adapter je Dateityp
      pruefen → src/pruefen/regeln/index.ts  eine Regel je Datei
      hinweise → src/hinweise/               eine Hinweissuche je Datei
```

- **Container** (ADR 0005): TypeScript läuft direkt mit Node. `./brain test` und `./brain typecheck` nehmen das Image `llm-wiki-werkzeug-test` (Stufe `test`, mit TypeScript), alle übrigen Befehle das schlankere Laufzeit-Image `llm-wiki-werkzeug` (Stufe `werkzeug`, ohne TypeScript; Veröffentlichung und Scan). Das Tag hängt nur an `Dockerfile`, `package.json` und Lockfile; der Quellcode wird eingehängt, nicht kopiert.
- **Plattformen** (ADR 0010, Nachtrag Ticket #86): Die veröffentlichten Images in GHCR gibt es nur für `linux/amd64`. Auf arm64-Rechnern (z. B. Apple Silicon) baut `./brain` das Werkzeug-Image lokal und nativ; ein Pull des veröffentlichten Images läuft dort nur mit Emulation (QEMU/binfmt, bei Docker Desktop eingebaut).

- **Signatur und Herkunft prüfen** (ADR 0010, Ticket #127): Jedes veröffentlichte Image ist mit cosign keyless signiert und trägt Build-Provenance und SBOM. Prüfung gegen das Digest (`<digest>` aus der Paketseite oder `docker buildx imagetools inspect`), hier für `llm-wiki`; für `brain-ui` den Namen tauschen:

  ```bash
  cosign verify --certificate-oidc-issuer https://token.actions.githubusercontent.com --certificate-identity-regexp '^https://github\.com/marmer/knowledge-distillery/\.github/workflows/publish\.yml@refs/(heads/main|tags/.+)$' ghcr.io/marmer/knowledge-distillery/llm-wiki@sha256:<digest>
  cosign verify-attestation --type https://slsa.dev/provenance/v1 --certificate-oidc-issuer https://token.actions.githubusercontent.com --certificate-identity-regexp '^https://github\.com/marmer/knowledge-distillery/\.github/workflows/publish\.yml@refs/(heads/main|tags/.+)$' ghcr.io/marmer/knowledge-distillery/llm-wiki@sha256:<digest>
  cosign verify-attestation --type https://cyclonedx.org/bom --certificate-oidc-issuer https://token.actions.githubusercontent.com --certificate-identity-regexp '^https://github\.com/marmer/knowledge-distillery/\.github/workflows/publish\.yml@refs/(heads/main|tags/.+)$' ghcr.io/marmer/knowledge-distillery/llm-wiki@sha256:<digest>
  ```

  Die Identität nennt nur die Workflow-Datei `publish.yml` in diesem Repo auf `main` oder einem Release-Tag; `publish.yml` prüft jeden Lauf mit genau dieser Identität.
- **Eine Nahtstelle** (ADR 0002): Skills und Tests rufen Werkzeuglogik nur über `./brain` auf. Daneben sind nur `git` und `date -u` direkt erlaubt.
- **Abgeleitete Seiten** (ADR 0004): `index.md` (bei großen Bereichen auch die Unter-Indizes) und `pruefkorb.md` erzeugt `./brain aufbereiten`; `pruefen` meldet, wenn sie veraltet sind.

### Erweitern

- **Neuer Dateityp:** neue Datei unter `llm-wiki/src/auszug/adapter/` (Typ `Adapter`: `name`, `endungen`, `auszug()`, das Markdown mit Stellenmarken `[Stelle: <Art> <Nummer>[ – <Titel>]]` liefert) und ein Eintrag in `ADAPTER` in `llm-wiki/src/auszug/adapter.ts`.
- **Neue Prüfregel:** neue Datei unter `llm-wiki/src/pruefen/regeln/` (Typ `Regel`: `name`, `pruefe(wiki)` → Befunde) und ein Eintrag in `REGELN` in `llm-wiki/src/pruefen/regeln/index.ts`.
- **Neue Pflichtdatei oder Ordner eines neuen Brains:** in `layout()` in `llm-wiki/src/format.ts` eintragen und das leere Fixture `llm-wiki/fixtures/brain-format-1-leer` angleichen; der Test vergleicht das ganze Zielverzeichnis von `anlegen` damit.
- Seitenformat und Regeln ändern sich nur zusammen mit `llm-wiki/SCHEMA.md`; neue Begriffe gehören ins `GLOSSARY.md`, Entscheidungen als ADR nach `docs/adr/`.

### Stil

`.editorconfig` legt Einrückung (2 Leerzeichen, in Python 4), Zeilenende `lf`, Zeichensatz UTF-8 und Zeilenlänge (TypeScript 120, Python 100) fest; Biome (`llm-wiki/biome.json`) und ruff (`tests/ruff.toml`) sind darauf abgestimmt. Beide sind exakt gepinnt und liegen nur im Werkzeug-Container. Bewusst abgeschaltete Regeln: Biome `noNonNullAssertion`, `useTemplate`, `useImportType`, `noShadowRestrictedNames` (Name `toString` aus `mdast-util-to-string`) und `noImplicitAnyLet` (der strikte Typecheck deckt es ab); ruff `E501` (Zeilenlänge regelt der Formatierer).

#### Pre-Commit-Hook

`.githooks/pre-commit` ruft vor jedem Commit `./brain stil` auf die gestageten TypeScript-, JSON- und Python-Dateien auf (nie `content/`, `raw/`) und bricht bei Verstößen ab; ohne Docker bricht er mit der Meldung „nicht geprüft“ ab, statt still zu bestehen. Git führt versionierte Hooks nie von selbst aus: Der erste `./brain`-Aufruf in einem Klon ohne gesetzten `core.hooksPath` setzt ihn lokal auf `.githooks` und meldet das einmal in einer Zeile. Ein anders gesetzter Wert bleibt unberührt. Rückbau: `git config --unset core.hooksPath` (einmalig umgehen: `git commit --no-verify`). Agenten-Worktrees teilen die Konfiguration des Klons.

### Tests

- `./brain test`: führt zuerst `./brain typecheck`, dann `./brain stil` aus (bei Typfehlern oder Stilverstößen Abbruch), dann die Tests der Werkzeuge (Node-Testrunner im Container; Filter z. B. `./brain test --test-name-pattern=anlegen`). Sie rufen `./brain` so auf wie Skills und Kuratierende.
- **Coverage** (Vertrag zu SonarCloud): `./brain test --coverage` schreibt lcov (nur `llm-wiki/src`) nach `.brain/coverage/node/lcov.info`, `./brain test --host --coverage` Cobertura-XML (Pfade relativ zur Klon-Wurzel, nur `tests/`) nach `.brain/coverage/python/coverage.xml` (zieht `pytest-cov` in der Host-venv nach). Die Berichte liegen nur in diesem festen, ignorierten Ordner, werden je Lauf neu geschrieben und die Testausgabe bleibt unverändert; ohne `--coverage` entsteht nichts und die Läufe bleiben wie zuvor.
- Hook-Tests (`llm-wiki/test/hook.test.ts`) laufen in temporären Git-Repos, nie im echten Klon.
- `python -m pytest tests`: Python-Tests mit pytest (virtuelle Umgebung mit `pip install pytest pyyaml`): `test_brain_ui_image.py` für die Oberfläche, `test_brain_launcher.py` für die Host-Hälfte von `./brain` (Registry und Brain-Wurzeln einhängen, `anlegen`-Ziel, Git-Identität), die die Node-Tests nie erreichen. Die Integrationstests brauchen Docker und werden sonst als übersprungen gemeldet (`-rs` zeigt den Grund); die UI-Tests dauern einige Minuten.
