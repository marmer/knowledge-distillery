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

## Ergänzung (Ticket #31): Image-Veröffentlichung auf GHCR

Dieser Abschnitt ergänzt die Veröffentlichung der gebauten Images; er steht bewusst am Dateiende und ändert keine obigen Abschnitte.

### Entscheidung

- **Nur GHCR, ein Namensschema.** Beide Images (`llm-wiki` = Werkzeug-Image von `./brain`, `brain-ui` = Oberfläche) werden in die GitHub Container Registry veröffentlicht: `ghcr.io/marmer/knowledge-distillery/<image>`. Das Repo-Stück entspricht `GITHUB_REPOSITORY` (in Kleinbuchstaben), das Image-Stück dem Ordnernamen des Dockerfiles. Docker Hub bleibt weg: Es gibt keine Docker-Hub-Zugangsdaten für dieses Repo, und ein zweites Registry-Abbild ohne Consumer kostet nur Pflege und Zugangsverwaltung. GHCR bringt die nötige Anbindung ohnehin mit: Anmeldung über das `GITHUB_TOKEN` des Laufs, cosign keyless über GitHub-OIDC, Attestationen über die GitHub-API.
- **Eigener Workflow `.github/workflows/publish.yml`, nicht Teil von `ci-ok`.** Trigger: `push` auf `main` (das Mergeen ist über `ci-ok` bereits geprüft, die Veröffentlichung folgt dem Merge), `release: published` und `workflow_dispatch`. Bewusst kein `pull_request`-Trigger: Pull Requests (auch aus Forks) veröffentlichen nie. Der Workflow erbt die Pins der übrigen Pipeline (Checkout, BuildKit, Build-Push) und prüft die Images nicht neu — das übernimmt `image-scan`.
- **Tagging.** Jede Veröffentlichung erhält den vollständigen Commit-SHA (unveränderliche Referenz, wie im `images`-Job von `ci.yml`). Dazu ein Weiter-Tag: ein Push auf `main` setzt `latest`; ein Release (`release: published`) setzt zusätzlich seinen Release-Tag (`latest` folgt `main`, nicht Releases). Ein `workflow_dispatch`-Lauf erhält nur `test-<run_id>` (nie `latest`, nie den SHA) und dient zum Testen des Workflows; die Test-Tags werden danach gelöscht (siehe Wartungspunkte).
- **Multi-Arch: `linux/amd64` und `linux/arm64`.** *(Geändert durch Nachtrag Ticket #86: die Veröffentlichung baut nur noch `linux/amd64`, ohne QEMU.)* Ein buildx-Lauf pro Image baut beide Architekturen (QEMU auf dem Standard-Runner; beide Images basieren auf `node:26.14.0-slim`, das multi-arch vorliegt). Die Laufzeit misst der erste Veröffentlichungslauf auf `main` (QEMU-Emulation von `linux/arm64` ist der Kostenfaktor) und bleibt im Rahmen des 90-Minuten-Timeouts des Jobs. Bewusst keine nativen ARM-Runner: Sie würden die Prüfung auf zwei Läufe plus Manifest-Zusammenführung spalten und die Pipeline von der Runner-Verfügbarkeit abhängig machen; QEMU kostet Laufzeit, hält aber einen Lauf und ein Tag-Schema pro Image.
- **Signatur und Attestationen je Image.** Die Signatur erzeugt `cosign sign` (keyless, OIDC-Issuer `https://token.actions.githubusercontent.com`, Eintrag im Rekor-Transparency-Log) auf das Digest der Manifest-Liste. Zwei Attestationen werden an dasselbe Image-Digest gebunden und in GHCR abgelegt (`push-to-registry`): die Build-Provenance (SLSA, `actions/attest-build-provenance`) und die CycloneDX-SBOM (`actions/attest` mit `sbom-path`). Die SBOM erzeugt Syft direkt gegen die Registry-Referenz (Multi-Arch lässt sich nicht in den lokalen Daemon laden), mit demselben gepinnten Syft-Image wie `image-scan.yml`; sie liegt zusätzlich als Artefakt vor (90 Tage auf `main`, sonst 7). Verifikation: `cosign verify` und `cosign verify-attestation` gegen das Image-Digest (Befehle im README; der Workflow prüft selbst, Nachtrag Ticket #127).
- **Badges: Navigation und Status, keine Größen- oder Versions-Badges.** Das README verlinkt je Image die GHCR-Package-Seite (dort stehen Versionen und Größen) und zeigt den Status des Veröffentlichungs-Workflows auf `main`. Dynamische Badge-Dienste (shields.io) haben keine GHCR-Anbindung, die GitHub-Packages-API verlangt auch für öffentliche Pakete ein Token, und eine selbst aktualisierte Badge-Datei würde einen zweiten Repo- oder Gist-Unterbau nötig machen — für dieses Repo nicht gerechtfertigt. Der Teil „Image-Größe“ ist damit bewusst nicht als Badge, sondern als Link darstellbar.
- **Rechte und Concurrency.** Job-Rechte: `contents: read`, `packages: write` (Push von Image, Signatur und Attestationen), `id-token: write` (keyless), `attestations: write` (GitHub-Attestations-API). `concurrency` gruppiert nach Workflow und Ref, `cancel-in-progress: false`: Ein Veröffentlichungslauf wird mitten im Push nicht unterbrochen (sonst tags ohne Signatur), überholte Läufe warten.

### Wartungspunkte

- **Einmalig: Package-Sichtbarkeit auf Public stellen.** Neue GHCR-Pakete sind standardmäßig privat, und es gibt weder eine REST- noch eine GraphQL-API dafür (nur die UI: Package-Seite → Package settings → Change visibility → Public; danach kann ein öffentliches Paket nicht mehr privat werden). Nach der ersten Veröffentlichung die Sichtbarkeit von `knowledge-distillery/llm-wiki` und `knowledge-distillery/brain-ui` auf Public stellen, sonst können Externe nicht pullen.
- **Test-Tags aufräumen.** Jeder `workflow_dispatch`-Lauf veröffentlicht `test-<run_id>`-Tags; nach dem Test die zugehörigen Package-Versionen löschen (UI oder `gh api` gegen die Packages-API: `DELETE /user/packages/container/<name>/versions/<id>`; Versions-Listen liefert `GET /user/packages/container/<name>/versions`).
- **Docker-Hub-Zugangsdaten** wären Voraussetzung, falls später Docker Hub dazukommen soll (dann eigenes Ticket mit Namensschema und Spiegelung).

### Erwogene Alternativen

- **Docker Hub zusätzlich:** verworfen (keine Zugangsdaten; kein Consumer; doppelte Pflege).
- **Nur `linux/amd64`:** zunächst verworfen (Basis-Images sind multi-arch, der Build mit QEMU schien machbar). *Durch Nachtrag Ticket #86 gewählt; siehe dort.*
- **buildx-eigene `provenance`/`sbom`-Attestationen beim Build:** verworfen. Sie hingen an BuildKit und wären ohne GitHub-OIDC-Signatur nur schwer zu verifizieren; die Attestationen über `actions/attest` sind keyless signiert und mit `cosign verify-attestation` prüfbar.
- **Größen-/Versions-Badge über selbst gepflegte Badge-JSON:** verworfen (Zweitrepo/Gist-Unterbau, Push-Schutz auf `main`; siehe Entscheidung oben).

### Folgen

- Jeder Merge auf `main` veröffentlicht die Images neu (SHA- und `latest`-Tag); ein roher Veröffentlichungslauf ist sichtbar als roter Lauf unter Actions und per Mail an den Eigentümer (Standard-Benachrichtigung).
- Die Images sind öffentlich ziehbar (`ghcr.io/marmer/knowledge-distillery/…`); Signaturen und Attestationen machen die Herkunft jedes Images prüfbar.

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

## Nachtrag (Ticket #45): Mutation Testing

Mutation Testing (Stryker) läuft als eigener, nur meldender Workflow und ist nicht Teil von `ci-ok`; der einzige Required Check bleibt `ci-ok`. Entscheidung, Positivliste und Zwangs-Test stehen in ADR 0011.

## Nachtrag (Ticket #95): Image-Jobs

- Die Jobs `images` (ci.yml) und `publish` (publish.yml) sind wieder eingeschaltet. Die Runner sind mit einem Docker-Hub-Konto angemeldet, das Docker Hub ablehnt; deshalb wählt jeder Job mit Buildx vorher den Docker-Hub-Weg (Nachtrag Spec #20 unten; zuvor starr `docker logout`). Die Anmeldung der Runner selbst bleibt unverändert (GitHub-seitig).

## Nachtrag (Spec #20, Ticket #95): Wege zu Docker Hub

### Entscheidung

- **Eine Composite Action für alle Image-Jobs: `.github/actions/docker-hub-weg`.** Sie zieht vorab ein digest-gepinntes Probe-Image (`alpine:3.23`) und wählt den ersten funktionierenden Weg in dieser Reihenfolge: 1. die Anmeldung, die der Runner mitbringt (ohne Abmeldung), 2. der Spiegel `mirror.gcr.io` (anonym), 3. `docker logout` und anonymer Zug. Die Auswahl steht in `waehle-weg.sh` und wird von `tests/test_docker_hub_weg.py` mit einem gefälschten `docker` geprüft. Die Aktion richtet danach Buildx einmal ein: Beim Spiegel setzt sie das Builder-Image (`mirror.gcr.io/moby/buildkit@sha256:…`) und eine BuildKit-Konfiguration (`buildkitd-spiegel.toml`, `docker.io` wird über `mirror.gcr.io` gespiegelt), sonst den Standard. Buildx bleibt Standard-Builder des Jobs; `docker build` (auch mit `DOCKER_BUILDKIT=1`) läuft darüber und bekommt die Spiegelung mit.
- **Warnung statt stillem Grün.** Greift ein Ersatzweg, gibt die Aktion `::warning::` mit dem Grund aus (letzte Fehlerzeile des Probe-Pulls, Workflow-Befehle darin entschärft). Ohne Ersatzweg bricht der Job mit einer Fehlermeldung ab.
- **Schalter per `workflow_dispatch`.** `publish.yml` bietet `erzwungen` (automatisch, mirror, logout). Ein erzwungener Weg überspringt die vorigen Wege, wird aber geprüft. Dispatch-Läufe veröffentlichen nur `test-<run_id>`-Tags (ADR-Regel oben), damit beide Ersatzwege je einmal real in der CI belegt sind.
- **Keine neuen Rechte, keine Secrets.** Die Aktion liest nur `GITHUB_OUTPUT`, `GITHUB_ACTION_PATH` und die Eingaben (über `env`, nie per Skript-Einsetzung im `run`-Text).
- **Ausnahme für zizmor.** `publish.yml` ruft die lokale Aktion mit `./…` auf wie `ci.yml`; das Self-Repository-Audit steht deshalb für diese Datei in `.github/zizmor.yml` (Prüfdatum 2027-06-14).

### Wartungspunkte

- **Digests pflegen:** Probe (`alpine:3.23`) und Builder-Image (`moby/buildkit:buildx-stable-1`) sind gepinnt (das QEMU-Image entfiel mit Nachtrag Ticket #86). Bei einem Wechsel `waehle-weg.sh`, `tests/test_docker_hub_weg.py` und diesen Abschnitt gemeinsam ändern: der Test vergleicht die Digests mit festen Konstanten, er prüft also nicht nur das Format.
- **Anmeldung der Runner:** Sie bleibt bestehen. Ob sie ganz entfällt, ist eine Entscheidung des Eigentümers (Rückbau-Punkt 4 aus Ticket #95). Solange Docker Hub sie ablehnt, zieht der Weg 2 bzw. 3, mit Warnung in jedem Lauf.
- **Plain `docker pull`/`docker run` von Docker-Hub-Images:** Der Spiegelweg leitet nur Buildx und `docker build` um. Ein neuer Job mit reinem `docker run` eines Docker-Hub-Images braucht eine eigene Prüfung (oder den Weg 3).

### Erwogene Alternativen

- **`registry-mirrors` im Docker-Daemon des Runners** (`/etc/docker/daemon.json` per sudo, Neustart): verworfen. Es greift in den Runner-Daemon ein und würde für alle Jobs den Daemon umkonfigurieren; die BuildKit-Konfiguration erreicht denselben Zweck ohne Eingriff in den Host.
- **Probe und Buildx in jeder Aktion einzeln:** verworfen. Die Auswahl wäre an mehreren Stellen zu pflegen; jetzt steht sie in genau einer Aktion.
- **Ersatzweg direkt in `werkzeug-image`:** verworfen. Die Aktion würde sich selbst per `./…` aufrufen, und das Self-Repository-Audit von zizmor lässt sich für Composite Actions nicht über die Ausnahmeliste abschalten. Die Jobs rufen `docker-hub-weg` deshalb vor `werkzeug-image` auf; ein Test prüft die Reihenfolge in allen Workflows.

### Folgen

- Der Spiegel `mirror.gcr.io` wird Teil der Lieferkette der Images (Basis-Images per Digest, anonym gezogen); der Digest der Basis-Images bleibt die Prüfgrundlage.
- Jeder Lauf nennt seinen Weg im Log (`::notice::Docker-Hub-Weg: …`); ein Ersatzweg ist im Lauf als Warnung sichtbar.

## Nachtrag (Ticket #86): Veröffentlichung nur für linux/amd64

Dieser Nachtrag ändert die Entscheidung „Multi-Arch: `linux/amd64` und `linux/arm64`“ aus der Ergänzung zu Ticket #31 (dort als geändert gekennzeichnet). Alle übrigen Entscheidungen dieses ADR bleiben.

### Entscheidung

- **Nur `linux/amd64`.** `publish.yml` baut beide Images nur für `linux/amd64`. Es gibt keinen QEMU-Schritt mehr (kein `docker/setup-qemu-action`, keine binfmt-Ausgabe der Aktion `docker-hub-weg`).
- **arm64 wird vorerst nicht angeboten.** Anlass ist der Befund aus Ticket #86: Der arm64-Schritt unter QEMU brach in zwei von zehn real gelaufenen Läufen mit SIGILL (Exit 132) ab, bei unverändertem Dockerfile. Eine Wiederholung als Lösung kommt nicht in Frage; die Entscheidung trifft der Eigentümer.

### Folgen

- **Für ARM-Nutzer (Apple Silicon, ARM-Server):** Das veröffentlichte Image gibt es nur als amd64. Ein `docker pull` auf arm64 findet ohne Emulation kein passendes Image. Mit Emulation (QEMU/binfmt, bei Docker Desktop eingebaut) läuft das amd64-Image, aber langsamer.
- **`./brain` baut lokal:** Das Werkzeug-Image entsteht beim ersten Aufruf aus dem Dockerfile. Auf arm64 baut es nativ, weil das Basis-Image `node:26.14.0-slim` multi-arch ist. Das ist der Weg für ARM-Rechner ohne Emulation.
- **Keine Abhängigkeit von arm64 im Repo:** Geprüft in Ticket #86 (`brain`, `startBrainUI.sh`, Compose-Datei und Dockerfiles): keine `--platform`-Angaben, keine architekturabhängigen Downloads, keine Abhängigkeit von einem arm64-Image.
- **Wieder aufnehmen nur per eigenem Ticket.** Der naheliegende Weg wäre ein nativer Runner `ubuntu-24.04-arm` je Architektur mit Zusammenführung der Manifest-Liste; Signatur und Attestationen würden dann am Index-Digest hängen. Das ist nicht entschieden.
- **Digest-Pflege:** Das QEMU-Image (`tonistiigi/binfmt`) entfällt als gepinnter Wert.

### Erwogene Alternativen

- **arm64 unter QEMU beibehalten und Fehlschläge wiederholen:** verworfen. Der Fehler ist nicht zuverlässig reproduzierbar und Wiederholungen wären keine Ursache-Behebung.
- **Nur den Node-Schritt nativ holen (`npm ci --cpu=arm64` in einer Build-Stufe):** nicht gewählt. Die übrigen Node-Schritte blieben unter QEMU, der Befund bliebe also im Kern bestehen.
- **Native arm64-Runner jetzt:** vom Eigentümer zurückgestellt; nicht Teil dieses Nachtrags.

## Nachtrag (Ticket #127): Prüfung im Workflow

### Entscheidung

- **Der Workflow prüft jedes Image nach Signatur und Attestationen.** Je Image drei Schritte gegen das Digest: `cosign verify` (Signatur), `cosign verify-attestation --type https://slsa.dev/provenance/v1` (Build-Provenance) und `cosign verify-attestation --type https://cyclonedx.org/bom` (SBOM). Ein Fehlschlag macht den Lauf rot; es gibt kein `continue-on-error`.
- **Enge Identität.** Der Issuer ist der GitHub-OIDC-Issuer. Die Identität ist genau dieser Workflow an dem Ref des Laufs (`github.workflow_ref`), nicht das Repo-Präfix. Im Workflow gibt es keine Regexp.
- **Volle Prädikat-URIs statt cosign-Kürzel,** damit die Zuordnung nicht von der cosign-Version abhängt.
- **Nutzer-Befehle im README** nennen die Identität als Regexp auf `main` und Release-Tags derselben Workflow-Datei. Ein Test (`tests/test_ci_verdrahtung.py`) hält Issuer, Prädikat-Typen und Workflow-Pfad im README und im Workflow gleich.

## Nachtrag (Ticket #32): lokaler Sicherheitsscan über `./brain`

Dieser Nachtrag nimmt eine Ausnahme von Entscheidung 5 dieses ADR zurück („Keine neue `./brain`-Funktion für Scans“; Spec #20 hat dieselbe Regel unter „Nahtstellen“), nur für zwei Prüfungen, und lässt alles andere unverändert.

### Entscheidung

- **Ein Befehl für zwei Prüfungen.** `./brain sicherheit fs` führt die Ausnahmeliste (`tests/trivyignore-pruefen.py`) und Trivy auf Dateisystem und Konfiguration aus; `./brain sicherheit geheimnisse` führt gitleaks über die ganze Git-Historie aus. Die Naht liegt in `dev/sicherheit.sh`; der Befehl im Launcher `brain` läuft auf dem Rechner, wie `./brain test --host`, nicht im Container.
- **Keine Zugangsdaten, kein Docker-Socket.** Trivy läuft als gepinnter Container ohne Socket (braucht nur Docker), gitleaks als gepinntes Binary mit geprüfter Prüfsumme unter `.brain/sicherheit`.
- **Die CI ruft dieselbe Naht auf.** Der Job `gitleaks` (`security.yml`) ruft `./brain sicherheit geheimnisse`; der Job `dateisystem` (`image-scan.yml`) ruft die Aktion `trivy-scan` mit `fs`, und die Aktion ruft `./brain sicherheit fs --sarif …`. Die Ausnahmeprüfung steht nur noch in der Naht.
- **Umfang des Historien-Scans.** In der CI (`CI=true`, von GitHub gesetzt) scannt gitleaks wie bisher alle Refs (Standard, ohne `--log-opts`). Lokal sind es nur die Remote-Zweige, Tags und HEAD (`--log-opts="--remotes --tags HEAD"`). Der lokale Umfang ist bewusst kleiner: Lokale, nicht gepushte Zweige hätten sonst einen Befund, den die CI nicht sieht. Die CI findet damit nichts weniger als vorher; `tests/test_sicherheit.py` sichert den CI-Umfang ab.
- **Pins an einer Stelle.** Trivy-Digest, Trivy-Gate (`TRIVY_GATE`), gitleaks-Version und -Prüfsumme stehen in `dev/sicherheit-pins.env`. Die Aktion für den Image-Scan liest sie von dort; `tests/test_sicherheit.py` hält fest, dass die Werte sonst nirgends stehen.
- **Bleibt in der CI:** der Image-Scan (braucht gebaute Images und den Docker-Socket), die Syft-SBOMs und der SARIF-Upload in den Security-Tab. Der Befehl `fs` schreibt SARIF nur auf Anforderung (`--sarif`).

### Begründung der Ausnahme

Die Verwerfung in Entscheidung 5 stützte sich auf zwei Gründe: Der Launcher würde von Diensten und Zugangsdaten abhängig, und Scans im Container bräuchten Container-in-Container. Beides trifft auf `fs` und `geheimnisse` nicht zu: Sie brauchen keine Zugangsdaten und keinen Socket, und sie laufen auf dem Rechner wie `test --host`. Der Image-Scan erfüllt den Grund dagegen weiterhin, deshalb bleibt er in der CI. Das Ziel „keine zwei Wahrheiten“ (Ticket #32) ist für die beiden Prüfungen so erreicht: Lokal und in der CI läuft derselbe Code mit denselben Pins.

### Folgen

- Eine Änderung an Trivy, am Gate oder an gitleaks ändert `dev/sicherheit-pins.env` (eine Stelle) und wirkt lokal und in der CI gleich.
- Lokal braucht `fs` Docker und Netz für die Trivy-Datenbank; `geheimnisse` braucht Netz nur beim ersten Lauf (Download des Binarys).
- Der Befehl ist nur ein Dienst für Entwickler und die CI. Er ist kein neuer Weg für Scans im Container; der Launcher bleibt der Weg zu Tests und Werkzeugen.
- Die Verwerfung „Scans als `./brain`-Befehle“ gilt für den Image-Scan weiter.
