# Veröffentlichung auf GitHub und Gate-Pipeline als dünner Adapter über `./brain test` (ergänzt ADR 0005 und ADR 0007)

Dieser ADR ergänzt ADR 0005 (Werkzeuge nur im Container, `./brain`) und ADR 0007 (Engine-Repo ohne Fachinhalte). Beide bleiben als Verlauf stehen. Die Regel „keine CI“ aus `AGENTS.md` entfällt damit.

## Kontext

Das Engine-Repo enthält nach ADR 0007 keine Fachinhalte, nur Werkzeuge, Oberfläche, Skills, Vorlage, Tests und synthetische Beispiele. Es kann deshalb öffentlich liegen. Bisher prüfte nur der Mensch oder Agent vor dem Merge lokal mit `./brain test`; nichts verhinderte einen Merge mit rotem Stand. Mit dem Umzug nach GitHub (Spec #429) gibt es die Möglichkeit, dieselbe Prüfung bei jedem PR zwingend zu machen.

## Entscheidung

1. **Öffentlich von Anfang an, als Einzel-Commit.** Das Repo wird auf GitHub mit einem einzigen Anfangs-Commit veröffentlicht, nicht mit der bisherigen Historie. Die Historie bleibt im GitLab-Repo erhalten. So gelangt nichts aus alten Ständen (Entwürfe, Zwischenstände) versehentlich in die Öffentlichkeit, und es gibt nichts zu bereinigen. Fachinhalte gab es nie im Repo (ADR 0007).
2. **CI als dünner Adapter über `./brain test`.** Die Pipeline (`.github/workflows/ci.yml`) ruft nur die vorhandenen Befehle auf (`./brain test`, `./brain test --host`), baut beide Dockerfiles und führt Shellcheck aus. Die Prüflogik bleibt in `./brain` und den Tests (ADR 0005); die Pipeline hat keine eigene. Was lokal grün ist, ist in CI grün, und umgekehrt.
3. **Ein Required Check: `ci-ok`.** Ein Sammel-Job hängt von allen Prüf-Jobs ab, läuft immer (`if: always()`) und schlägt bei jedem nicht erfolgreichen Job fehl. Das Ruleset auf `main` verlangt nur diesen einen Check. Neue Jobs ändern das Ruleset nicht; sie werden in `needs` von `ci-ok` aufgenommen. Das Ruleset wird erst scharf, nachdem `ci-ok` einmal grün war (sonst ließe sich nichts mehr mergen); es verlangt einen PR, verbietet Force-Push und direkten Push und fordert keine Freigabe durch eine zweite Person. Zusammengeführt wird per Squash, mit Auto-Merge und Löschen des Branches nach dem Merge.
4. **Coverage als Dateivertrag.** Spätere Prüfungen (Abdeckung, Sonar) lesen ihre Eingaben aus Dateien unter `.brain/coverage`, die `./brain test` schreibt. Die Pipeline reicht diese Dateien nur weiter.
5. **Keine neue `./brain`-Funktion für Scans.** Statische Scans und Dienste (Sonar, Trivy, CodeQL) laufen als eigene Jobs oder Actions in der Pipeline, nicht als Befehle von `./brain`. Der Launcher bleibt der Weg zu Tests und Werkzeugen, kein Plattform-Adapter.
6. **Gehärtet:** Alle Actions sind auf vollständige Commit-SHAs gepinnt (Version als Kommentar), Rechte standardmäßig `contents: read`, veraltete PR-Läufe werden per `concurrency` abgebrochen, Workflows werden mit `actionlint` und `zizmor` geprüft.
7. **SonarCloud als Job `sonar` (`sonar.yml`, #436).** Der Job führt `./brain test --coverage` und `./brain test --host --coverage` aus, scannt per CI-Analyse (`sonar-project.properties`; die automatische Analyse von SonarCloud ist aus) und wartet auf das Quality Gate "Sonar way" auf neuem Code. Er hängt an `ci-ok`. `SONAR_TOKEN` steht nur auf den beiden Sonar-Schritten. PRs aus Forks und von Dependabot bekommen das Secret nicht: Nur dort meldet der Job das per Hinweis und endet grün ohne Analyse (ein Dependabot-Secret ließe sich nicht setzen, ohne den Tokenwert zu kennen). Bei `schedule`, `push` auf `main` und `workflow_dispatch` ist das Token Pflicht: Fehlt es oder ist es abgelaufen, scheitert der Job mit klarer Meldung. Ein roter Wochenlauf wird sichtbar als roter Lauf unter Actions und per Mail von GitHub an den Eigentümer des Repos (Standard-Benachrichtigung für fehlgeschlagene Workflow-Läufe); ein automatisches Issue für rote Wochenläufe gibt es bewusst nicht (es bräuchte `issues: write` im Job) und bleibt als offene Möglichkeit vermerkt. Wartungspunkt: Das Token läuft am 14.03.2027 ab und muss davor erneuert werden (`gh secret set SONAR_TOKEN`). Zusätzlich läuft `sonar.yml` wöchentlich (`schedule`, montags) und per Hand allein auf `main`, damit neue Sonar-Regeln auch ohne Code-Änderung auffallen.
8. **Dependabot-Auto-Merge (`dependabot-automerge.yml`, #434).** Patch- und Minor-Updates von `dependabot[bot]` aktivieren per `gh pr merge --auto --squash` den Auto-Merge (Typ aus `dependabot/fetch-metadata`); gemergt wird erst bei grünem `ci-ok`. Der Workflow nutzt `pull_request`, checkt keinen PR-Code aus und hat Schreibrechte nur im Job. Major-Updates bleiben offen für die manuelle Prüfung: Die Gruppen in `dependabot.yml` fassen nur Minor und Patch zusammen, Majors kommen als eigene PRs. Majors des Docker-Images `node` sind ausgeschlossen (`ignore` nur für `node`; Majors anderer Docker-Abhängigkeiten kommen als eigene PRs), damit die Node-Hauptversion nur bewusst über ein Ticket wechselt (siehe Entscheidung 9).
9. **Node 26.** Die Images (`llm-wiki/Dockerfile`, `brain-ui/Dockerfile`) stehen auf `node:26.14.0-slim` (Dependabot-PR, vom Nutzer bewusst behalten). `@types/node` (26er-Linie) und `engines` (`>=26`) folgen. Ein künftiger Sprung der Hauptversion ändert Images, `@types/node` und `engines` gemeinsam in einem Ticket; Dependabot schlägt ihn nicht vor.
10. **Ausnahmen mit Begründung und Prüfdatum.** Trivy-Ausnahmen (`.trivyignore.yaml`) tragen Ablaufdatum und werden von `tests/trivyignore-pruefen.py` geprüft. CodeQL-Filter (`codeql-config.yml`) und `sonar.exclusions` (`sonar-project.properties`) tragen einen Kommentar mit Begründung und Prüfdatum; eine automatische Prüfung wie bei Trivy gibt es dort bewusst noch nicht und bleibt offen für Ticket #30 (Sonar-Altlasten).

## Wartungspunkte

- **Trivy-Ausnahmen laufen am 2027-03-01 ab.** `tests/trivyignore-pruefen.py` (Job `dateisystem`) schlägt dann fehl, und Trivy ignoriert die Einträge nicht mehr, die Funde kehren zurück. Vorher jede Ausnahme prüfen: Gibt es inzwischen einen Fix, fliegt sie raus, sonst wird Begründung und Datum erneuert.
- **`SONAR_TOKEN` läuft am 2027-03-14 ab.** Davor erneuern (`gh secret set SONAR_TOKEN`), sonst scheitert der Job `sonar` auf `main` und im wöchentlichen Lauf (die Analyse mit abgelaufenem Token scheitert auch auf eigenen PRs; nur bei Fork- und Dependabot-PRs entfällt sie ohne Token).
- **Prüfdaten der CodeQL-Filter und von `sonar.exclusions`:** 2027-06-14 (Kommentar in den jeweiligen Dateien).

## Erwogene Alternativen

- **Historie mitveröffentlichen:** verworfen. Sie bringt Risiko ohne Nutzen; die vollständige Historie bleibt im GitLab-Repo.
- **Ein Required Check je Job:** verworfen. Jeder neue Job bräuchte eine Änderung am Ruleset, und umbenannte Jobs blockierten Merges ohne Hinweis.
- **Eigene Prüflogik in der Pipeline (YAML-Schritte statt `./brain test`):** verworfen. Sie liefe neben den Tests und könnte von ihnen abweichen.
- **Scans als `./brain`-Befehle:** verworfen. Sie machten den Launcher abhängig von Diensten und Zugangsdaten und brächten Container-in-Container-Probleme.

## Folgen

- Ein Merge auf `main` setzt einen grünen `ci-ok` voraus; wer lokal vor dem Push `./brain test` laufen lässt, spart sich die Wartezeit.
- Die Pipeline braucht Docker auf dem Runner; `ubuntu-24.04` für alle Jobs mit Docker, das leichtere `ubuntu-slim` nur für Jobs ohne Docker (Shellcheck, `ci-ok`).
- Der Node-Kompiliercache von `./brain test` (#420) liegt bewusst im Container und verschwindet mit ihm; in der Pipeline wirkt er innerhalb eines Laufs. Über Läufe hinweg tragen der BuildKit-Cache (Image-Schichten samt `npm ci`) und der pip-Cache der Host-venv.
- Die Entwickler-Arbeitsweise (PR statt GitLab-MR) stellt ein eigenes Ticket um; dieser ADR regelt nur die Pipeline.

## Nachtrag (Ticket #29, 2026-12-15): nur die nötigen Prüfungen je Änderung

- **Der Job `changes` in ci.yml klassifiziert die im Pull Request geänderten Dateien** (via
  `tests/klassifizieren.py`, Allowlist statt Blocklist): `tests`, `host`, `images`, `image-scan` und
  `sonar` laufen nur, wenn nicht ALLE geänderten Pfade auf die Allowlist passen (derzeit nur `docs/`).
  Unbekannte oder neue Pfade lösen immer den vollen Lauf aus; ein Push auf `main` läuft immer
  vollständig (alle Events außer `pull_request` melden `voll=true`). `ci-ok` erscheint weiterhin bei
  jedem Lauf (`if: always()`, einziger Required Check) und wertet `skipped` als in Ordnung — so wird
  ein Doku-only-PR in wenigen Minuten grün, ohne dass der Required Check hängt.
- **Die Allowlist ist eng und bleibt durch Tests wahr:** `README.md` steht bewusst nicht auf der
  Liste, weil `tests/test_brain_ui_image.py` das Repo-README liest. `tests/test_klassifizieren.py`
  erzwingt, dass kein Test und kein Werkzeug (geprüft in `tests/`, `llm-wiki/test/`, `llm-wiki/src/`,
  `llm-wiki/launcher/`, `.githooks/`, `dev/`, `brain`, `startBrainUI.sh`; Kommentare zählen nicht)
  eine Datei unter einem Allowlist-Pfad liest; wird das nötig, schlägt der Test fehl und erzwingt die
  Anpassung. Ein weiterer Test belegt, dass ein unbekannter Pfad den vollen Lauf auslöst.
- **Die Sicherheits-Workflows bleiben ungefiltert:** `security.yml` (CodeQL, gitleaks, Dependency
  Review, hadolint, zizmor) ist auch in ci.yml nicht gated. Die Aufrufstellen von `image-scan.yml`
  und `sonar.yml` in ci.yml werden dagegen gated: `sonar` führt die Testsuite doppelt mit Coverage
  aus und `image-scan` baut beide Images — ohne Gating würde kein Doku-only-PR die Acceptance
  criteria von Ticket #29 („grün in wenigen Minuten“) erfüllen. Die eigenständigen Wochenläufe
  (schedule) aller drei Workflows bleiben unverändert vollständig; in ihren Dateien gibt es keine
  `paths`-Filter, gesteuert wird nur die Aufrufstelle in ci.yml.
- **Folgen:** Doku-only-PRs überspringen die teuren Prüfungen (schnelleres Feedback, weniger
  Build-Minuten); eine Erweiterung der Allowlist besteht den Enforcement-Test nur, wenn kein Test und
  kein Werkzeug die neuen Pfade liest; ein Doku-Verweis in einem Test oder Werkzeug wird zum Befund,
  der zur Anpassung zwingt.
