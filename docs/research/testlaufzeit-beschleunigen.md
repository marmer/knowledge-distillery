# Testlaufzeit beschleunigen: Recherche und Messung

Stand: 2026-12-13. Quellen: Messungen auf dem Entwicklerrechner (WSL2, 20 logische Kerne, 23 GB RAM, Docker 29.10.1, Node 24.21.0 im Werkzeug-Image, Python 3.14.4, pytest 9.2.0, pytest-xdist 3.9.0 in einer Wegwerf-venv), Quelltext von `brain`, `tests/*.py`, `llm-wiki/test/hilfen.ts`; Doku von Node v24 (`test.html`, `cli.html`, `module.html`), pytest-xdist (`distribution.html`, `how-to.html`, `known-limitations.html`) und pytest (`how-to/tmp_path.html`), gelesen am 2026-12-13. Nicht geprüft: Läufe auf einem anderen Rechner, Docker-Doku zu Port-Vergabe, Reihenfolge-Unabhängigkeit der pytest-Tests (kein Zufallslauf).

Messbedingung: Auf dem Rechner liefen zeitweise andere Agenten (Load Average 5 bis 29 bei 20 Kernen). Die Zahlen sind deshalb Obergrenzen mit Streuung; je Zahl steht, wie oft gemessen wurde. Kein Messlauf hat versionierte Dateien geändert; alle Läufe mit `BRAIN_KEINE_COMPLETION=1` und temporärem `HOME`.

## 1. Ist-Messung

### Stufen von `./brain test`

| Stufe | Messung | Anmerkung |
|---|---|---|
| `typecheck` | 9,5 / 8,9 / 10,2 s | davon rund 0,8 s Container-Start (`docker run --rm … true`: 0,85 / 0,74 / 0,86 s) |
| `stil` | 8,9 / 9,0 / 9,9 s | Biome und ruff |
| Node-Tests (603 Fälle, 80 Dateien) | gesamt `./brain test`: 238,6 s (Load 15 bis 29), 193,7 s und 196,0 s (Load 5 bis 13) | Stufen laufen nacheinander (`brain`, Zweig `BRAIN_IM_CONTAINER=1`); Testanteil also rund 175 bis 180 s |
| Node mit `--test-concurrency=8` | 215,2 s (eine Messung, Load stieg dabei) | nicht besser als der Standard |

Die Summe der Fallzeiten im JUnit-Bericht ist 2985 s gegen 227 s Wanduhr (Lauf 1): Node führt die Testdateien schon parallel aus. Laut Doku läuft jede Datei in einem eigenen Kindprozess, die Parallelität steuert `--test-concurrency`, Standard `os.availableParallelism() - 1` (Node-CLI-Doku, `--test-concurrency`; Node-Test-Doku, Abschnitt „Test runner execution model“). Hier sind das 19 gleichzeitige Dateien auf 20 Kernen.

Teuerste Dateien (Summe der Fallzeiten unter Fremdlast, Lauf 1): `auszug` 154 s (21 Fälle), `arc42` 141 s (13), `abloesung` 124 s (5), `indexstufen` 111 s, `brain-port` 109 s, `excel-stellen` 108 s. Teuerster Einzelfall: `abloesung` „unbekannter status“ mit 51,5 s. Diese Werte sind durch Konkurrenz um die Kerne aufgebläht; die Rangfolge ist belastbarer als die Sekunden.

Kostentreiber: Jeder Test baut ein Wegwerf-Brain (`neuesRepo`, billig) und startet `./brain` als Kindprozess (`spawnSync` in `hilfen.ts`). Im Container ist das ein direkter Node-Start ohne weiteres Docker, aber mit Typ-Entfernung und Modulladen: 3 Messungen 429 bis 446 ms je Aufruf (`pruefen`, `fassungen`). Es gibt 394 Aufrufstellen von `brainCli*` in 80 Testdateien, manche in Schleifen. Nicht gemessen: Anteil der Aufrufe an der Gesamt-CPU-Zeit.

### `./brain test --host` (pytest, 107 Tests, serielle Läufe)

| Lauf | Dauer |
|---|---|
| mit `--durations` (Load 1,7) | 205,6 s (pytest: 198,9 s) |
| mit JUnit (Load 1,6) | 201,4 s |

Je Datei (JUnit, Lauf 2): `test_brain_launcher.py` 149,6 s (48 Tests, im Mittel 3,1 s), `test_brain_ui_image.py` 49,2 s (21 Tests, davon Setup 46 s, Rest Abbau), `test_brain_completion.py` 1,4 s, `test_mr_abschliessen.py` 0,2 s. Teuerste Fälle (Lauf 1): Setup `staged_index_ui` 31,8 s, Setup `running_ui` 11,5 s, Setup `synthetic_ui` 7,5 s, danach Launcher-Tests mit 9,2 s bis 2,2 s. Die drei UI-Fixtures (`scope="module"`) rufen je `docker compose build` (aus dem Cache) und `docker run` eines Quartz-Containers auf und warten auf HTTP 200. Die Launcher-Tests rufen `startBrainUI.sh` und damit je Test mehrere Container-Starts des Werkzeug-Images auf; Docker für das Portal ist durch eine Attrappe ersetzt.

Die `host-venv` installiert nur `pytest pyyaml` ohne Versionen (`brain`, Host-Zweig); gelaufen ist pytest 9.2.0.

## 2. Primärquellen

- **Node:** Mit Prozess-Isolation läuft jede Testdatei in einem eigenen Kindprozess; Parallelität über `--test-concurrency`, Standard `os.availableParallelism() - 1`; bei `--test-isolation=none` ist sie 1 (seit v22.8.0 als `--experimental-test-isolation`, seit v23.6.0 umbenannt). Tests innerhalb einer Datei laufen standardmäßig nacheinander (`concurrency: false`), und selbst bei `true` bleiben sie auf dem Event-Loop eines Threads. `--test-shard=<index>/<total>` teilt die Dateien in gleiche Teile (seit v20.5.0); es dient laut Doku dem Verteilen über Rechner oder Prozesse. Quellen: `nodejs.org/docs/latest-v24.x/api/test.html` (Abschnitte „Test runner execution model“, `test()`, `run()`), `…/cli.html` (Einträge der drei Flags).
- **Node-Kompiliercache:** `NODE_COMPILE_CACHE=<dir>` legt V8-Code-Cache für CommonJS, ESM und TypeScript-Module ab; er kann den ersten Ladevorgang verlangsamen, spätere Ladevorgänge beschleunigen; Schreiben beim Prozessende; ein fehlgeschlagenes Schreiben heißt nur erneutes Kompilieren; Verhalten bei gleichzeitigem Schreiben mehrerer Prozesse ist nicht dokumentiert (seit v22.1.0, nicht mehr experimentell seit v24.15.0). Quelle: `…/module.html`, Abschnitt „Module compile cache“.
- **pytest-xdist:** Modi `load` (Standard, an freie Worker, ohne Reihenfolge), `loadscope` (Modul oder Klasse), `loadfile` (Datei), `loadgroup` (Marke `xdist_group`), `worksteal`. `-n auto` nutzt physische Kerne, `-n logical` logische. Tests müssen auf allen Workern in gleicher Zahl und Reihenfolge gesammelt werden. Quellen: `pytest-xdist.readthedocs.io/en/stable/distribution.html`, `…/known-limitations.html`.
- **Gemeinsame Fixtures:** Ein Session-Fixture läuft je Worker einmal; einmalige Arbeit über alle Worker gelingt mit `FileLock` im Verzeichnis `tmp_path_factory.getbasetemp().parent`; `worker_id` identifiziert den Worker. Quellen: `…/how-to.html` (Abschnitte „Making session-scoped fixtures execute only once“, „Identifying the worker process during a test“), pytest `how-to/tmp_path.html` (`tmp_path_factory` ist session-weit).

## 3. Befunde

**A. Der pytest-Lauf ist zu fast 100 % seriell, und die Dateien sind ungleich groß.** `-n 4 --dist loadfile` brachte keinen Gewinn (258 s und 203 s gegen 201 s seriell): `test_brain_launcher.py` allein dauert 150 s und bleibt auf einem Worker; gleichzeitig laufende UI-Container nehmen ihm CPU. `-n 4 --dist load` lief in 89 s, aber mit einem Fehlschlag (eine Messung).

**B. Der Fehlschlag ist eine echte Isolationslücke, kein Rauschen.** `test_portal_ordner_lenkt_dienst_json_um_ohne_den_klon_anzufassen` liest `ROOT/.brain/portal/dienst.json` vor und nach dem Lauf und verlangt Gleichheit (`tests/test_brain_launcher.py`, Zeilen 589 bis 603). Parallel laufende Launcher-Tests rufen `startBrainUI.sh` ohne `BRAIN_PORTAL_ORDNER` auf und schreiben dieselbe Datei neu; der Diff liegt in einer Port-Ziffer. Reproduziert in 3 von 3 Läufen mit `-x` (`-n 4` zweimal, `-n 8` einmal). Seriell besteht der Test nur, weil nichts anderes dazwischen schreibt. Der Schluss auf die Ursache stammt aus dem Diff und dem Lesen des Tests; der Schreiber wurde nicht einzeln nachgewiesen.

**C. Port-Vergabe ist wettlaufanfällig, sobald parallel gelaufen wird.** `_free_port` (UI-Tests) und `_freier_port` (Launcher) binden Port 0, geben ihn frei und reichen die Nummer erst danach weiter. Bei einem Worker ist das Fenster klein, bei mehreren größer. In den vier `-n`-Läufen trat keine Kollision auf; das beweist nur, dass sie selten ist (eigene Einschätzung, Docker-Doku dazu nicht gelesen).

**D. Die Node-Stufe ist CPU-gebunden und schon parallel.** Mehr Parallelität bringt dort nichts (Standard 19 auf 20 Kernen; 8 war langsamer). Gewinn bringt weniger Arbeit je Aufruf oder Überlappung der Vorstufen. Ob die Wanduhr von der CPU-Summe oder von der längsten Datei bestimmt wird, ist nicht gemessen; dafür fehlt eine Messung auf ruhigem Rechner mit Start und Ende je Datei.

**E. Kompiliercache senkt die Kosten je `./brain`-Aufruf.** Im Container mit `NODE_COMPILE_CACHE=/tmp/ncc`: erster Aufruf 516 ms, danach 289 / 307 / 284 ms gegen 429 bis 446 ms ohne (je 3 bis 4 Messungen, Load 10 bis 14). Rund 35 % je Aufruf.

## 4. Optionen

Gewinne sind Schätzungen aus obigen Messungen, nicht gemessene Gesamtläufe.

| Nr | Option | Erwarteter Gewinn (Schätzung) | Aufwand | Risiko für Testqualität | Empfehlung |
|---|---|---|---|---|---|
| 1 | Isolationslücke in `test_portal_ordner_lenkt_dienst_json…` beheben: jeder Launcher-Test nutzt ein eigenes `BRAIN_PORTAL_ORDNER` (Fixture `start_umgebung`), Prüfung der Klon-Datei entfällt oder läuft in einem Test, der nichts teilt | 0 s allein; Voraussetzung für 2 | klein | senkt Risiko: ein versteckter Zustand im Klon fällt weg; die Aussage „Klon bleibt unberührt“ bleibt prüfbar über ein Klon-Snapshot vor und nach einem ganzen Lauf (`brain` meldet das schon) | zuerst |
| 2 | `pytest-xdist` mit `-n 4 --dist load` im Host-Zweig von `brain` (venv-Marker für nachinstallierte Pakete, Versionen pinnen); `-n auto` zählt nur physische Kerne | 201 s auf rund 90 s (gemessen 89 s mit einem Fehlschlag aus Nr 1), also etwa minus 55 % | klein bis mittel | gleiche 107 Fälle; Risiko: Port-Wettlauf (C), Reihenfolge-Abhängigkeit unbekannt (kein Lauf in Zufallsreihenfolge), mehr gleichzeitige Docker-Last. Gegenmaßnahme: Probe 10 Läufe, dann Pflichtlauf | zweitens |
| 3 | UI-Fixtures bündeln: die drei Quartz-Container gleichzeitig starten oder je Datei trennen, damit `load` sie verteilt; `docker compose build` einmal je Lauf statt je Fixture | Setup 46 s auf etwa 32 s (längster Start); bei Nr 2 zusätzlich bis etwa 15 s Wanduhr | mittel | gleiche Prüfungen; Port-Wettlauf bleibt; Docker-Port von Docker vergeben lassen (`-p 127.0.0.1::8080`, `docker port`) beseitigt ihn (eigene Einschätzung) | drittens |
| 4 | `NODE_COMPILE_CACHE` im Zweig `test` von `brain` auf ein Verzeichnis im Container (`mktemp -d`) | je Aufruf minus 35 %; hochgerechnet 10 bis 25 s von 175 s (Schätzung, Aufrufanteil unbekannt) | klein (eine Umgebungsvariable) | gleiche Fälle; Cache nur Kompilat; bei Fehlern nur Neukompilieren. Nicht dokumentiert: gleichzeitiges Schreiben (Doku Abschnitt „Module compile cache“). Probe: 5 Läufe auf Gleichheit der Ergebnisse | erst, nach Nr 2 |
| 5 | Typecheck, Stil und Node-Tests überlappen (Hintergrundprozesse im Container, am Ende alle Exitcodes prüfen) | etwa 18 s von 195 s (minus 9 %); bei Typfehlern kein früher Abbruch mehr | klein | gleiche Fälle; Vertrag ändert sich („Tests erst nach grünem Typecheck“, `brain`-Hilfe); Folgefehler in der Ausgabe möglich | optional; wenn der Abbruch vor den Tests nicht mehr wichtig ist |
| 6 | `--test-shard` | 0 s auf einem Rechner (die Dateien laufen schon mit 19 Prozessen); nur sinnvoll über mehrere Rechner | mittel | keine zusätzlichen | nicht nötig (kein CI, AGENTS.md) |
| 7 | `--test-concurrency` ändern | 8 war langsamer (215 s gegen 195 s, eine Messung); mehr als 19 sinnlos bei 20 Kernen | klein | keine | nicht ändern |
| 8 | Lange Dateien (`auszug`, `arc42`, `abloesung`) teilen, damit die längste Datei die Wanduhr nicht bestimmt | unbekannt; nur sinnvoll, wenn die Wanduhr von der längsten Datei abhängt (D) | mittel | gleiche Fälle | erst messen (Start/Ende je Datei auf ruhigem Rechner) |
| 9 | Node-Tests statt `./brain`-Prozess die Befehlsfunktionen im Prozess aufrufen (`src/befehle/*`) | je Aufruf 0,3 bis 0,45 s gespart; große Teile der 175 s, aber nicht abschätzbar | hoch | schwächere Aussage (Exitcodes, Argumentparser, Prozessgrenze nicht mehr abgedeckt); nur mit einer Handvoll CLI-Fällen pro Befehl als Rauchtest vertretbar | später, nur bei weiterem Bedarf |
| 10 | Zwischenläufe nach Änderung (Impact-Auswahl): `brain test` reicht schon Argumente an Node, hängt aber den Glob immer an (`brain`, Zeile 160), also keine Dateiauswahl; Pfade durchreichen; pytest hat `-k` | Zwischenlauf von Minuten auf Sekunden | klein bis mittel | nur Zwischenläufe; Pflichtlauf vor dem Merge bleibt voll (Grundregel); Gefahr: Auswahl übersieht Abhängigkeit, wird vor dem Merge sowieso nachgeholt | parallel zu Nr 4 |
| 11 | Fixtures je Modul statt je Test für `neuesRepo` | gering: Das Anlegen eines Brains kostet Millisekunden, die Zeit steckt im Prozessstart | mittel | höher: Tests ändern ihr Brain, geteilter Zustand | nicht empfohlen |
| 12 | Echte Docker-Starts in den Launcher-Tests durch Attrappe ersetzen | bis etwa 100 s der 150 s, Schätzung | mittel | hoch: Die Tests prüfen gerade das Zusammenspiel mit dem echten Image | nicht empfohlen |

## 5. Empfehlung und Reihenfolge

1. Nr 1 und Nr 2 zusammen: Isolationslücke beheben, dann `-n 4 --dist load`. Host-Lauf von rund 200 s auf rund 90 s (Schätzung aus gemessenen 89 s). Vor der Umstellung 10 Läufe in Folge im neuen Modus ohne Fehlschlag; Pflichtlauf bleibt der volle.
2. Nr 3: UI-Fixtures entflechten und den Port von Docker vergeben lassen; bringt weitere 15 bis 20 s und beseitigt das Wettlaufrisiko aus C.
3. Nr 4: `NODE_COMPILE_CACHE` im Node-Lauf; etwa 10 bis 25 s von 195 s. Danach Nr 10 für schnelle Zwischenläufe.
4. Messen vor dem Entscheiden: Start und Ende je Node-Datei auf ruhigem Rechner (D); erst danach Nr 8 oder 9 erwägen.

Insgesamt: Host-Lauf und Node-Lauf zusammen von rund 400 s auf rund 250 s (Schätzung), ohne einen Fall zu streichen oder zu überspringen.

## 6. Offene Fragen

- **Zufallsreihenfolge:** Ob einzelne pytest-Tests von der Reihenfolge abhängen, ist nicht geprüft; der serielle Lauf besteht, `--dist load` hat laut Doku keine garantierte Reihenfolge.
- **Last von außen:** Alle Messungen laufen neben anderen Agenten; ein Lauf auf ruhigem Rechner würde Gewinne schärfer fassen.
- **`pytest` und `pyyaml` ungepinnt:** Die `host-venv` nimmt, was pip liefert; mit xdist sollten die Versionen festgelegt werden.
