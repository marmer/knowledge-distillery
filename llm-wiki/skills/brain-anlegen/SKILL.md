---
name: brain-anlegen
description: Legt mit ./brain anlegen ein neues, leeres Brain an einem anderen Ort an – Konfiguration, Gerüst, Skill-Stubs, Launcher und Vorlage-AGENTS.md, ohne Engine-Code und ohne arc42 – und führt danach in den Init. Verwenden, wenn die Kuratierenden für ein neues Projekt oder einen neuen Kunden ein eigenes Wiki starten wollen; ein schon vorhandenes Brain (frischer Klon, Engine-Wechsel) richtet brain-einrichten ein.
---

# Wiki anlegen (v1)

Version: `brain-anlegen/v6`. v6: vorhandenes Brain im Ziel führt zu `brain-einrichten`, die Einrichtungsdetails stehen nur dort. v5: `description` grenzt gegen `brain-einrichten` ab (#389). v4: `anlegen` und `einrichten` tragen das Brain in die Registry der Engine ein (Portal und `./startBrainUI.sh start <name>` finden es; kein Handgriff im JSON mehr, #388). v3: `anlegen` macht das Ziel selbst zum Git-Repo (Branch `main`, ein Startcommit); fehlt Git auf dem Rechner, meldet der Skill das, fragt nach der Einrichtung und holt den Repo-Schritt mit `./brain repo-einrichten` nach (#384). v2: Skill von altem Namen auf `brain-anlegen` umbenannt (#371); Seiten mit dem alten Namen bleiben gültig.

Legt ein neues, leeres Brain an. Was es enthält, legt allein `./brain anlegen` fest (Layout des aktuellen Formats, `llm-wiki/src/format.ts`); kopiere nie selbst Dateien dazu. Engine-Code wird nicht kopiert; die Engine findet das Brain über den Launcher.

## Ablauf

1. **Zielpfad klären.** Frage nach dem Ordner für das neue Brain, falls er nicht genannt ist. Er muss leer sein, noch nicht existieren oder nur ein leeres `.git` enthalten (etwa ein frisch geklonter leerer Remote); er darf außerhalb dieses Repos liegen.
2. `./brain anlegen <zielpfad> [--engine-quelle <git-url>] [--name <name>]` ausführen. Die Engine-Quelle (Git-URL dieser Engine) braucht ein Brain, damit `einrichten` auf einem frischen Rechner die Engine holen kann; ohne sie bleibt das Feld `engine-quelle` leer und `einrichten` verlangt `--engine <pfad>`.
   - Exit 0: JSON mit `ziel`, `dateien`, `ordner`, `git`, `registry`, `einrichten` (der Befehl für den nächsten Schritt) und `naechsterSchritt`. `registry` nennt `name`, `status` (`neu` oder `vorhanden`) und `start` (`./startBrainUI.sh start <name>`): Das Brain steht jetzt in der Registry der Engine. Der Name kommt aus `--name`, sonst aus dem Ordnernamen; ist er für ein anderes Brain belegt, lehnt `anlegen` ab, ohne etwas anzulegen: frage dann nach einem Namen und rufe mit `--name` erneut auf. `git` nennt den Repo-Zustand: `{ vorhanden: true, init: true, commit: "<kurz>" }` (Repo auf `main` mit genau einem Startcommit, Identität des Aufrufers, sonst feste Rückfall-Identität; `.local/` und `.brain/` sind ignoriert; `init: false`, wenn ein leeres `.git` schon da war) oder `{ vorhanden: false }`.
   - **`git.vorhanden: false`** (Git fehlt auf dem Rechner; Exit bleibt 0, das Brain ist angelegt, nur ohne Repo): Melde das den Kuratierenden und **frage, ob Git eingerichtet werden soll**. Installiere nie ungefragt; ohne Zustimmung bleibt es bei der Meldung. Nach der Einrichtung im Zielordner `./brain repo-einrichten` aufrufen: legt `git init -b main` und den Startcommit nach und ist idempotent (hat das Brain schon Commits, meldet es `nichtsZuTun`).
   - „nicht leer“: nichts wurde geschrieben. Nenne den Kuratierenden die gemeldeten Einträge. Leere oder lösche den Ordner nie selbst. Zeigen die Einträge ein vorhandenes Brain (`brain-konfig.json`), frage, ob es auf diesem Rechner eingerichtet werden soll; bei Zustimmung rufe `./brain skill brain-einrichten` auf und folge ihm, statt die Einrichtung hier nachzubauen. Sonst frage nach einem anderen Ort.
3. **Einrichten** im Zielordner: `./brain einrichten --engine <engine>` (den Befehl nennt `einrichten` aus Schritt 2). Name, Registry, Startbefehl und jede Abweichung (Name belegt, veraltete Stubs) behandelt `brain-einrichten`; melde dessen Ergebnis (Registry-Name und Startbefehl) in der Zusammenfassung.
4. **Remote und Push** bleiben bei den Kuratierenden (`git remote add origin …`, `git push -u origin main`); das Repo selbst ist schon angelegt (siehe `git` oben), `git init` ist kein Handgriff mehr.
5. **Prüfen** im Zielordner: `./brain aufbereiten`, dann `./brain pruefen` muss `[]` liefern.

## Ergebnis melden

Nenne den Zielordner und was angelegt wurde. **Nächster Schritt ist der Init:** Im neuen Ordner eine Agenten-Session starten und den Skill `brain-ziel` aufrufen. Er legt im Gespräch Ziel, Perspektive und Bereiche fest und schreibt die Ziel-Seite `content/ziel.md`. Erst danach starten Ingests. Der Bereich arc42 entsteht erst, wenn jemand den Skill `brain-arc42` zum ersten Mal aufruft.
