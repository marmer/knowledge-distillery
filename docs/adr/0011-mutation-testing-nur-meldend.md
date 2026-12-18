# Mutation Testing: nur meldend, Positivliste, kein Gate-Teil (ergänzt ADR 0010 und ADR 0005)

Dieser ADR ergänzt ADR 0010 (Gate-Pipeline) um ein Werkzeug, das die CI nie blockiert. ADR 0010 bleibt als Verlauf stehen; der Required Check `ci-ok` bleibt unverändert.

## Kontext

Die Tests prüfen, ob Code tut, was er soll; sie zeigen nicht, ob sie jede Abweichung bemerken würden. Ein erkundender Pilot mit Stryker (Ticket #35) hat in den Prüfregeln und Hinweisregeln echte Testlücken gefunden (etwa Pfade ohne Negativfall, Toleranzen bei Zeitstempeln ohne Test). Er hat aber auch gezeigt, wo Mutation Testing nicht taugt: Laufzeit-, Dienst-, Prozess- und Docker-Code brauchen über zwei Minuten je Testlauf und hängen oft.

Stryker hat keinen Runner für `node --test`. Der Command-Runner geht, kennt aber keine Testzuordnung je Mutante (`perTest`), also läuft je Mutante die Vollsuite oder eine Teilmenge, die man pflegen muss.

## Entscheidung

1. **Nur meldend, nie Teil von `ci-ok`.** Mutation Testing blockiert nichts. Überlebende Mutanten stehen in der Job-Zusammenfassung (Datei, Zeile, Mutation); Stryker-Berichte (JSON und HTML) liegen als Artifact vor. Keine GitHub-Annotations, keine Score-Schwelle: `thresholds.break` ist `null`. Eine Schwelle ist ein eigener späterer Schritt.
2. **Positivliste statt Gesamtcode.** Mutiert werden nur Bereiche mit schneller, rein logischer Testbasis: die Prüfregeln (`llm-wiki/src/pruefen`), die Hinweisregeln (`llm-wiki/src/hinweise`) und die Datums- und Stufenlogik im Wiki-Modul (`verfall`, `vertrauen`, `zeit`, `abloesung`, `ziel-stand`). Prozess-, Docker- und Darstellungscode bleibt draußen. Neue Bereiche kommen erst nach einer Probemessung zu Laufzeit und Ausbeute hinzu (Leitplanke; das Quellenregister entscheidet #35b nach einer Probemessung).
3. **Zuordnung in einer eigenen Datei.** `llm-wiki/test-stryker-mapping.json` enthält die Positivliste (`bereiche`), die Quelle→Test-Zuordnung (`zuordnung`) und die Ausschlüsse mit Ein-Zeiler-Begründung (`ausgeschlossen`). Die Stryker-Konfiguration (`llm-wiki/stryker.config.mjs`) bleibt dünn: Sie liest daraus, welche Dateien mutiert werden.
4. **Zwangs-Test in `./brain test`.** `llm-wiki/test/mutation-zuordnung.test.ts` verlangt, dass jede `.ts`-Datei in den Positivlisten-Bereichen entschieden ist (aufgenommen mit vorhandenen Testdateien, oder ausgeschlossen mit Begründung). Eine neue Datei oder ein Umbau, der eine Datei verschiebt, macht den Test rot, bevor eine Lücke unbemerkt bleibt.
5. **Command-Runner wählt die Tests je Mutante.** `llm-wiki/src/mutation/testlauf.ts` vergleicht die Sandbox-Kopie des Unterbaus mit dem Original: Die eine abweichende Quelldatei bestimmt die Testdateien. Der Trockenlauf (ohne Abweichung) prüft die Tests der gewählten Quellen; Stryker verlangt, dass sie grün sind.
6. **Befehl `./brain mutation`.** Der Lauf startet über den Launcher im Werkzeug-Image (Stryker und `ps` sind dort). Er hat drei Auswahlen: `--wochen` (ganze Positivliste), `--aus <datei>` (die Liste der geänderten Dateien aus `git diff --name-only`; der PR-Job schreibt sie selbst, der Befehl ruft git nicht auf) und `<datei>…`. `--inkrementell` nutzt den Stand des letzten Laufs unter `.brain/mutation`. Der Befehl ist kein Scan-Adapter nach ADR 0010 Entscheidung 5: Er führt Tests aus, ruft keinen Dienst auf und braucht keine Zugangsdaten.
7. **Zwei Workflows.** `mutation.yml` läuft im Pull Request nur bei Änderungen an Positivlisten-Dateien (`paths`) und mutiert nur die geänderten Dateien. Der Cache `.brain/mutation/incremental.json` gilt nur für denselben Hash von Zuordnung und Stryker-Konfiguration (Schlüssel und Präfix). Zuordnung und Konfiguration allein lösen keinen PR-Lauf aus: ohne geänderte Quelldatei gäbe es nichts zu mutieren, und ihre Wirkung misst der Wochenlauf. `mutation-wochenlauf.yml` läuft sonntags und per Hand über die ganze Positivliste, in Shards: der Job `planen` verteilt die Positivliste nach Dateigröße auf höchstens acht Shards (`./brain mutation --plan 8`), je Shard läuft ein Job mit eigenem Zeitlimit, und der Job `zusammenfassen` führt die Berichte zusammen (`./brain mutation --zusammenfassen`) und meldet tote Einträge der Zuordnung über alle Shards (0 Mutanten: verwaiste oder falsche Zuordnung). Ein einzelner Job hat das Zeitlimit von 180 Minuten gerissen (Ticket #45). Beide Workflows sind nicht Teil von `ci-ok`, pinnen Actions per SHA und haben nur `contents: read`. Für gezielte Nachweise (Ticket #121) nimmt der Wochenlauf per Hand eine Dateiliste (`gh workflow run mutation-wochenlauf.yml -f dateien=…`): je genannter Positivlisten-Datei ein Job, die Zusammenfassung ohne tote Einträge (`--gezielt`). Andere Pfade lehnt der Plan ab.
8. **Rauschen mindern.** Der Mutator `StringLiteral` ist ausgeschlossen, weil er Meldungstexte und Regelnamen verändert; im Pilot galten 11 der 43 überlebenden Mutanten als Rauschen. Ausgeschlossene Mutanten zählen in der Zusammenfassung nicht.
9. **Werkzeug-Image mit `procps`.** Stryker braucht `ps`, um Prozessbäume zu beenden und Timeouts zu erkennen; ohne `ps` meldet es Timeouts unter Last als erkannt. Stryker bleibt im Laufzeit-Image (es ist keine Testabhängigkeit wie TypeScript), TypeScript bleibt draußen.
10. **Zwei technische Umgehungen, mit Begründung.** (a) `tsconfigFile` zeigt auf einen nicht vorhandenen Namen: Stryker schreibt die tsconfig nur um, wenn sie `extends` oder `references` hat, und dafür lädt es die TypeScript-JS-API, die TypeScript 7 nicht mehr bietet. (b) `ignorePatterns` schließt die Verzeichnis-Symlinks der Skill-Stubs in den Fixtures aus, weil Stryker sie nicht kopieren kann; die eine Datei, die darauf zugreift (`skill-stubs.ts`), ist deshalb ausgeschlossen (mit Begründung in der Zuordnung).
11. **Parallelität.** `stryker.config.mjs` setzt `concurrency: 2` (Commit 979a903, Ticket #157). Ticket #45 nannte früher 4 Worker; dieser ADR nennt den heutigen Stand.

12. **Sperrklinke statt fester Zahl (Ticket #120).** Keine Score-Schwelle, sondern eine Sperrklinke: Der Score je Datei darf gegenüber der letzten Messung nicht sinken. Die Basis ist die Messung je Datei des letzten vollen Wochenlaufs auf main, versioniert in `llm-wiki/mutation-basis.json` (je Datei `gewertet` und `erkannt`, Schlüssel relativ zu `llm-wiki/`). Der Vergleich läuft im Job `zusammenfassen` über `./brain mutation --zusammenfassen`: Jede Datei unter der Basis erscheint als `::warning::` im Log und im Abschnitt „Score unter der letzten Messung“ der Zusammenfassung, mit beiden Scores. Der Vergleich ist exakt über Ganzzahlen (erkannt/gewertet), ohne Rundung. Dateien mit weniger als 30 gewerteten Mutanten, in der Basis oder im Lauf, sind ausgenommen: Dort verschiebt eine Mutante den Score um mehr als 3 Punkte, das ist Rauschen. Nur Warnung: Der Lauf bleibt grün, `ci-ok` ist davon nicht berührt. Die Basis-Datei kommt aus dem Artifact `mutation-zusammenfassung` (`basis.json`) des vollen Wochenlaufs auf main und wird per Pull Request ersetzt. Die Latte steigt damit nur über einen nachvollziehbaren Commit.

    **Warum eine versionierte Datei und kein Artifact-Vergleich:** Ein Vergleich gegen das Artifact des letzten erfolgreichen Laufs bräuchte `actions: read`, eine Suche nach der Run-ID und hat ein Ablaufdatum (30 Tage); er ließe sich nur in CI prüfen. Die Datei dagegen ist im Repo prüfbar (der Vergleich läuft mit synthetischen Daten in `./brain test`), ihre Änderung geht durch den Pull Request, und Basis und Code liegen im selben Stand. Der Preis: Die Basis wird nachgezogen, nicht automatisch. Bleibt das aus, vergleicht der Lauf gegen eine ältere Messung; die Warnung ist dann zu streng oder zu milde, nie ein Fehler.

## Erwogene Alternativen

- **Stryker mit `perTest`-Zuordnung über Coverage:** nicht verfügbar für `node --test` (kein Runner); ein eigener Coverage-Weg wäre mehr Unterbau als der Nutzen.
- **Alle Tests je Mutante:** verworfen. Die Vollsuite braucht rund 111 Sekunden je Mutante, die Teilmenge 16 bis 30 Sekunden (Pilot).
- **Mutation Testing als Gate (Score-Schwelle):** verworfen für den Start. Erst eine Messreihe zeigt, welche Schwelle trägt; sonst blockiert ein Rauschwert den Merge.
- **Eigene Skripte in der Pipeline statt `./brain mutation`:** verworfen. Die Logik läge neben den Tests und könnte von ihnen abweichen (ADR 0010, Entscheidung 2).

## Wartungspunkte

- **Positivliste erweitern** nur nach einer Probemessung (Laufzeit und Ausbeute); neue Dateien verlangen eine Zuordnung oder einen begründeten Ausschluss, der Zwangs-Test erzwingt das.
- **Tote Einträge** (Wochenlauf) sind Mappings, deren Testdateien nichts mehr prüfen: Zuordnung korrigieren oder die Datei ausschließen.
- **Stryker-Version** exakt gepinnt (Lockfile). Ein Versionssprung prüft die Zuordnung und die beiden Umgehungen aus Entscheidung 10 neu (TypeScript-7-API, Verzeichnis-Symlinks).
- **Basis der Sperrklinke** (`llm-wiki/mutation-basis.json`) nach jedem vollen Wochenlauf auf main aus dem Artifact `mutation-zusammenfassung` per PR ersetzen (Entscheidung 12).
- **Laufzeitwerte** des Wochenlaufs und des PR-Laufs stehen im Ticket #45 (gemessen auf dem Runner, nicht lokal).

## Folgen

- Eine Mutation, die kein Test abfängt, erscheint als Überlebender, ohne den Merge zu verhindern. Die Pflege entscheidet, ob ein Test nachkommt.
- Der PR-Lauf kostet nur bei Änderungen an der Positivliste Zeit; der Wochenlauf fängt Drift ohne Änderung ab.
- Die Entscheidung „Kein Gate“ gilt, bis eine Schwelle in einem eigenen Schritt beschlossen wird (#35b).
- Die Sperrklinke (Entscheidung 12) ist keine Schwelle: Sie meldet Rückgänge je Datei und blockiert nichts. Ein Gate bleibt Sache von #35b.
