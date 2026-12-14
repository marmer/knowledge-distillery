# Registry im Nutzerverzeichnis mit Format-Version (ergänzt ADR 0007)

Dieser ADR ergänzt ADR 0007 um den Ort der Registry. ADR 0007 bleibt als Verlauf stehen. Er ändert ausdrücklich die Festlegung „je Engine-Klon eine“.

## Kontext

Die Registry (`{"brains": [...]}`) lag im Engine-Klon unter `.brain/registry.json`. Jeder Klon hatte deshalb seine eigene Liste. `./brain einrichten` aus einem Brain-Repo arbeitet mit der Engine im Cache (`~/.cache/brain-engine/engine`), `./startBrainUI.sh portal` aus dem Entwicklungsklon mit dessen eigener Registry. Ein eingerichtetes Brain erschien dann im Portal nicht. Zusätzlich braucht die Registry eine Format-Version, damit Engines verschiedener Stände sich nicht gegenseitig die Datei verderben.

## Entscheidung

1. **Ort:** `$XDG_CONFIG_HOME/brain-engine/registry.json`, ohne gesetztes `XDG_CONFIG_HOME` `~/.config/brain-engine/registry.json`. Alle Engine-Klone auf einem Rechner teilen sie. `BRAIN_REGISTRY` nennt weiterhin einen anderen Ort.
2. **Format-Version:** Die Datei trägt `"version": 1`. Fehlt das Feld, gilt sie als Version 1, damit bestehende Dateien gültig bleiben.
3. **Abwärtskompatibilität:**
   - Innerhalb einer Version sind nur additive Änderungen erlaubt: neue Felder auf oberster Ebene oder je Eintrag. Ältere Engines ignorieren sie, und das Schreiben übernimmt den Rohinhalt, sodass unbekannte Felder erhalten bleiben.
   - Eine brechende Änderung bekommt eine neue Versionsnummer. Eine Engine, die eine höhere Version liest, bricht mit einer Meldung ab und schreibt nichts.
   - Eine ungültige `version` (kein positiver Integer) bricht ebenfalls ab.
4. **Übernahme:** Gibt es noch keine Datei am Standardort, aber die alte Registry im Engine-Klon (`.brain/registry.json`), übernimmt das erste Schreiben (`einrichten`, `anlegen`) deren Einträge. Die alte Datei bleibt unverändert. Der Launcher kennzeichnet den Standardort mit `BRAIN_REGISTRY_STANDARD=ja`, damit die Übernahme auch im Container greift. Mit gesetztem eigenem `BRAIN_REGISTRY` findet keine Übernahme statt.
5. **Lesende Befehle schreiben nie.** `liste` weist auf die alte Registry hin, solange die Übernahme nicht gelaufen ist.

## Erwogene Alternativen

- **Je Engine-Klon belassen, plus Sichtbarkeitsprüfung in `einrichten`:** verworfen. `einrichten` kann nicht wissen, aus welchem Klon das Portal später startet. Eine Prüfung wäre also nur eine Vermutung.
- **Nur eine Umgebungsvariable setzen:** verworfen. Sie gilt nur in der Shell, in der sie gesetzt ist, und hilft in frischen Instanzen nicht.

## Folgen

- Eine Festlegung der Registry gilt für alle Engine-Klone auf dem Rechner. Dazu gehört der Launcher `brain` mit der Standardbestimmung, die an einer Stelle steht.
- `einrichten` meldet die Übernahme ausdrücklich. Danach zeigen Portal und `liste` dieselbe Registry.
- Tests setzen `XDG_CONFIG_HOME` und `BRAIN_REGISTRY` selbst und berühren die echte Registry des Rechners nie.
- Die Übernahme ist einmalig und kopiert nur. Die alte Datei im Engine-Klon bleibt liegen; sie wird nicht mehr gelesen, außer für die Übernahme.
