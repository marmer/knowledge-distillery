---
name: brain-einrichten
description: Richtet ein vorhandenes Brain auf diesem Rechner ein (Engine anbinden, Skill-Stubs, Registry-Eintrag, Startbefehl) und prüft es danach. Verwenden nach einem frischen Klon des Brain-Repos oder einem Engine-Wechsel; verzweigt je nach Befund in Migration, Stubs oder anderen Namen. Für ein neues, leeres Brain in leerem Ordner gilt brain-anlegen.
---

# Brain einrichten

Version: `brain-einrichten/v1`.

Richtet ein **vorhandenes** Brain ein: Das Repo mit `brain-konfig.json`, `content/` und `raw/` liegt schon da, nur diesem Rechner fehlt die Anbindung an die Engine. Die Stubs dieses Skills sind im Brain-Repo versioniert; der Skill steht also im frischen Klon bereit, bevor die Engine vorhanden ist. Was `./brain einrichten` im Einzelnen tut, nennt `./brain --help`; ein neues Brain legt `brain-anlegen` an.

## Ablauf

Ziel: Das Brain läuft auf diesem Rechner, ist in der Registry eingetragen und `./brain pruefen` ist `[]`. Mache nichts ungefragt rückgängig oder um; Befunde nennst du den Kuratierenden, ändern darfst du nur die Schritte unten.

1. **Voraussetzungen prüfen.** Docker ist erreichbar (`docker info` meldet keinen Fehler) und Git ist vorhanden (`git --version`). Dazu braucht es eine Engine: entweder steht in `brain-konfig.json` das Feld `engine-quelle` (Git-URL), oder du kennst den Pfad einer lokalen Engine. Fehlt etwas, nenne es und frage nach; installiere nie ungefragt. Abschluss: alle drei Punkte sind benannt und erfüllt, oder die Kuratierenden haben entschieden, wie es weitergeht.
2. **Einrichten.** Im Brain-Ordner: `./brain einrichten [--engine <pfad>] [--name <name>]`. `--engine` nimmt eine lokale Engine statt der `engine-quelle`; `--name` wählt den Registry-Namen, sonst gilt der Ordnername. Abschluss: Exit 0 und Ausgabe mit Registry-Name und Startbefehl. Ein Fehler nennt den Grund; `Format … außerhalb` führt zu Ausgang A, `Name belegt` zu Ausgang C.
3. **Prüfen.** `./brain pruefen`, dazu `./brain hinweise`. Abschluss: jeder Befund ist gelesen und den Kuratierenden genannt (bei `[]` genügt die Meldung, dass nichts zu tun ist).
4. **Ausgang je nach Meldung.** Jeder Ausgang ist ein Angebot; Änderungen am Brain beginnen erst nach Zustimmung.
   - **A. Format außerhalb des Fensters** (`einrichten` oder `pruefen` meldet ein älteres Format im Versionsfenster): biete `./brain migrieren` an. Es erzeugt genau einen Commit und verlangt einen sauberen Arbeitsbaum; es läuft nie automatisch. Danach Schritt 2 und 3 wiederholen. Ein Format neuer als die Engine verlangt eine neuere Engine: nenne das und lege nichts um.
   - **B. Befunde der Regel `skill-stubs`**: `./brain stubs` ausführen und die geänderten Dateien unter `.agents/skills` und `.claude/skills` den Kuratierenden zum Commit vorlegen. Abschluss: `./brain pruefen` meldet keinen `skill-stubs`-Befund mehr.
   - **C. Name belegt** (ein anderes Brain trägt ihn in der Registry): frage nach einem anderen Namen und rufe `einrichten` mit `--name <name>` erneut auf. Die Registry bearbeitest du nie von Hand.
   - Andere Befunde bleiben bei den Kuratierenden; benenne sie mit Datei und Meldung.

## Ergebnis melden

Nenne Registry-Name, Startbefehl (`./startBrainUI.sh start <name>`) und Port (aus `./brain liste`), dazu den Hinweis, dass `./startBrainUI.sh portal` alle registrierten Brains in einer Übersicht zeigt. Nenne außerdem, was der Ausgang verändert hat (Migration, Stubs) und was offen bleibt.
