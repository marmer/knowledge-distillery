## Arbeitsweise

**Dieses Repo ist die Knowledge Distillery** (die Engine, ADR 0007): der Unterbau als Programm mit Werkzeugen, Oberfläche, Skills, Vorlage, Tests, ADRs, Glossar, Fixtures und Beispiel-Instanzen. Sinnbildlich füllt sie viele kleine Gehirne, die **Brains**. Fachinhalte gibt es hier nicht: Jede Wissensbasis liegt in einem eigenen **Brain-Repo** (Konfiguration, Launcher, Skill-Stubs, `raw/`, `content/`, `protokoll/`), dessen Arbeitsregeln `llm-wiki/vorlage/AGENTS.md` enthält. Die Wurzel dieses Repos ist selbst kein Brain (keine `brain-konfig.json`); wo ein Brain gebraucht wird, dient die synthetische Beispiel-Instanz `beispiele/leitstand-sued`.

- **Nur technische Änderungen** (`llm-wiki/`, `brain-ui/`, `tests/`, Skills, Vorlage, ADRs, Glossar): ein Branch und ein Pull Request pro Ticket (Skill `pr`, `Closes #<nr>` im PR-Text). Vorher muss `./brain test` grün sein (Typecheck, Stil, Tests; bei Änderungen an `tests/` und an der Host-Hälfte von `./brain` (alles nach dem Container-Zweig) zusätzlich `./brain test --host` (pytest auf dem Rechner, legt seine venv selbst an); die Node-Tests erreichen die Host-Hälfte nie), danach den PR anlegen und Auto-Merge anschalten (`gh pr merge --auto --squash`). Der Agent überwacht jeden PR mit `gh pr checks --watch` bis zum Merge und steuert bei Rot nach (kein Force-Push); gemergt wird nur bei grünem `ci-ok`, das Mergen übernimmt Auto-Merge. Danach `tests/pr-abschliessen.sh <pr> <ticket>` (wartet auf `MERGED`, schließt das Ticket, zieht das lokale `main` per ff auf `origin/main`). Keine langlebigen Integrationsbranches. Die Gate-Pipeline (`.github/workflows/ci.yml`, ADR 0010) führt `./brain test`, `./brain test --host`, Shellcheck und den Image-Scan aus; die Image-Builds (Job `images`) laufen mit, die Veröffentlichung (`publish.yml`, nur `linux/amd64`, ADR 0010 Nachtrag Ticket #86) läuft auf `main` nach dem Merge; die Jobs wählen vor Buildx den Docker-Hub-Weg (Aktion `.github/actions/docker-hub-weg`: Anmeldung des Runners, Spiegel `mirror.gcr.io`, sonst `docker logout`; Ticket #95); bei Pull Requests überspringt der Job `changes` die teuren Jobs (tests, host, images, image-scan, sonar), wenn alle geänderten Dateien auf die Allowlist in `tests/klassifizieren.py` passen (derzeit nur `docs/`) — ein Push auf `main` läuft immer vollständig. Der Sammel-Job `ci-ok` ist der einzige Required Check und wertet `skipped` als in Ordnung. Der Pre-Commit-Hook (`./brain stil`, braucht Docker) aktiviert sich beim ersten `./brain`-Aufruf im Klon selbst.
- **Coding-Standards** (`CODING_STANDARDS.md`): vor jeder Code- oder Teständerung in `llm-wiki/`, `brain-ui/` und `tests/` lesen; `/code-review` prüft das Diff dagegen.
- **Coverage:** Vor dem PR prüfen Agenten den Coverage-Bericht ihrer Änderung (`./brain test --coverage`, mit `--host` auch für pytest). Lücken in neuem Code schließen sie mit Tests für Positiv- und Negativfälle (fachlich, keine Füll-Tests auf Zeilenabdeckung); ein Absinken der Coverage nehmen sie nicht hin. 80 % auf neuem Code (Sonar way) ist die harte Untergrenze, kein Ziel.
- **Tests und Fixtures sind synthetisch:** Tests bauen sich ihr Brain selbst (`neuesRepo` in `llm-wiki/test/hilfen.ts`), nutzen die Fixtures unter `llm-wiki/fixtures/` oder die Beispiel-Instanz. Echte Fachinhalte gehören nie hierher.
- **Zwischenstände** (Auszüge, Entwürfe, Testausgaben, Scratch-Dateien) liegen nur in ignorierten Ordnern des Repos (`.brain/`) oder in temporären Verzeichnissen des Systems (`mktemp -d`, `$TMPDIR`); jeder Auftrag an einen Sub-Agenten nennt den Ablageort.
- **Neuer Skill im Katalog** (`llm-wiki/skills/<name>`): Die Engine führt ihn wie die übrigen über zwei versionierte Softlinks (`.agents/skills/<name>` → `../../llm-wiki/skills/<name>`, `.claude/skills/<name>` → `../../.agents/skills/<name>`), damit er nach `git pull` im Engine-Klon bereitsteht; `./brain test` meldet fehlende Links mit den fertigen `ln -s`-Befehlen. Danach Stubs und Fixtures regenerieren (nächster Punkt).
- **Skills und Vorlage:** Ändern sich Skill-`description`s oder die Vorlage-`AGENTS.md`, werden die Stubs und Fixtures neu erzeugt (`./brain anlegen` in einen Scratch-Ordner, dann `.agents/skills`, `.claude/skills` (Softlinks) und `AGENTS.md` nach `llm-wiki/fixtures/brain-format-2-leer` und `beispiele/leitstand-sued` kopieren).
- **Anschaulich:** Pull Requests, Tickets, Specs und Wayfinder-Karten folgen den Darstellungsregeln aus `.claude/skills/show-me/SKILL.md` (kleinste passende Visualisierung neben kurzem Text). In GitHub gern Mermaid; in der Konsole nur Text-Diagramme, weil Mermaid dort nicht gerendert wird.
- **Quellformate:** Tritt im Ingest eines Brains ein neues Format auf, wird es hier erschlossen: herausfinden und erproben, wie es sicher lesbar ist (nach den Regeln der Skills `tdd` und `code-review`; eigener Branch, eigener PR, `./brain test` grün). Nur wenn das nicht möglich ist, wird das Format zurückgewiesen; die Gründe stehen im Protokolleintrag bzw. in der Retro des Brains.
- **Begriffe und Entscheidungen:** Begriffe der Engine stehen in `GLOSSARY.md` (technisches Glossar), Entscheidungen in `docs/adr/`, Konventionen für Seiten, Belege und Bereiche in `llm-wiki/SCHEMA.md`. Werkzeuge nur über `./brain` (läuft im Container; `./brain --help`, Tests: `./brain test`).
- **Orchestrierte Arbeit (implement-spec, orchestrate, Sub-Agenten):** `docs/agents/orchestrierung.md` (Ports, Branches, Aufräumen).
- **Neues Brain** (`./brain anlegen`, Skill `brain-anlegen`): bekommt statt dieser Datei `llm-wiki/vorlage/AGENTS.md`. Regeln zur Wiki-Arbeit dort pflegen; Entwicklerwege dieses Repos (GitHub, Entwickler-Skills) gehören nur hierher.

## Für Agenten

- Gh-Befehle: `gh pr edit` und `gh issue view` brechen an der Projects-classic-Abfrage ab; `gh api` nutzen (PATCH auf `repos/marmer/knowledge-distillery/pulls/N` oder `issues/N`, Lesen über `issues/N`).
- Abschluss: Vor jedem Abschlussbericht `dev/fertig-pruefen.sh <pr> [worktree]` ausführen (PR MERGED, Worktree sauber).
- Brain-Läufe: Tests und Experimente rufen `./brain` über `dev/brain-isoliert.sh <argumente>` auf; Registry und Docker-Container werden dabei nur gelesen.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub project (`marmer/knowledge-distillery`), managed with the `gh` CLI. To create, read or label tickets and specs, see `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root, created lazily. See `docs/agents/domain.md`.
