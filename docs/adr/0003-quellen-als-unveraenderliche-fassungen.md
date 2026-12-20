# Quellen werden als unveränderliche Fassungen kopiert

Quellen können außerhalb des Repos liegen, an einem beliebigen lokalen Pfad, zum Beispiel in einem synchronisierten OneDrive-Ordner, und sich dort weiter ändern. Anhand der Prüfsumme wird jeder neue Stand erkannt und als eigene Fassung per Git LFS in `raw/` kopiert. Ältere Fassungen bleiben erhalten, und Wiki-Seiten belegen ihre Aussagen mit einer bestimmten Fassung. Die Prüfung gehört zum Ingest: Dateien in `raw/` werden immer geprüft, externe Pfade nur auf ausdrückliche Anweisung.

## Considered Options

- **Nur die Prüfsumme speichern, keine Kopie:** verworfen, weil der alte Stand dann verloren wäre und sich Aussagen, die auf ihm beruhen, nicht mehr nachprüfen ließen.
- **Zeitgesteuerte Prüfung:** verworfen, weil es nur eine Person gibt, die den Ingest auslöst.

## Nachtrag: Echte Quellen nur über das Register externer Quellen (Spec #290, Nachtrag)

Echte Quellen kommen nicht mehr per Handkopie nach `raw/`. Eine Kopie verliert ihre Herkunft: Ändert sich das Original, merkt das niemand. Stattdessen tragen die Kuratierenden die Datei oder ihren Ordner lokal in `.local/externe-quellen.txt` ein (gitignored, echte Pfade bleiben aus dem Repo). `./wiki fassungen --extern` liest die Originale nur lesend und legt jeden neuen Stand wie bisher als unveränderliche Fassung ab. Im Quellenregister steht nur eine neutrale Kennung `extern:<name>[/<hash12>]`.

- **Auswahl:** Mit `--extern <auswahl>…` kommen nur die gewählten Dateien ins Repo, nicht jeder Ordner ganz. Gewählt wird nach Ort im eingetragenen Ordner oder nach einer schon erfassten Quelle (`quelle:<id>`, `extern:…`). So lässt sich eine bestehende Quelle gezielt auf Änderungen prüfen, ohne ihren echten Pfad zu kennen. `--offen` listet, was noch nicht erfasst ist, ohne etwas anzulegen.
- **Zuordnung bestehender Kopien:** `--nur-zuordnen` stellt Quellen, die schon als Kopie in `raw/` erfasst waren, per Prüfsumme auf ihr Original um. Fassungen und Belege bleiben gültig, weil Belege auf Fassungen zeigen, nicht auf das Original. Eine lose Kopie mit nicht erfasstem Stand verhindert die Zuordnung (`kopie-abweichend`), statt still zu einer zweiten Quelle zu werden. Gibt es dasselbe Original in mehreren Ordnern, entscheidet die Reihenfolge der Einträge.
- Damit gilt die Prüfung externer Pfade weiterhin nur auf ausdrückliche Anweisung (`--extern`), ist für echte Quellen aber der einzige Weg ins Repo.

## Nachtrag: Schreib-Seam mit wählbarem Ablage-Modus (Spec #195, Ticket #198)

Beim Ingest entscheidet ein Schreib-Seam (`legeFassungAb` in `llm-wiki/src/quellen/ablage.ts`), wo eine neue Fassung landet — die Bytes werden nicht mehr an der Call-Site geschrieben:

- **referenz** (Default bei Quellen mit `extern:…`): keine Bytes in `raw/`; das Register hält Prüfsumme und den stabilen Datei-Identifikator `raw/fassungen/<id>/<hash12><endung>`, die Bytes bleiben am externen Original. Lesen löst der Lese-Seam on-demand auf und verifiziert die Prüfsumme. Belege und Fassungs-IDs bleiben gültig, weil sie auf die Fassung zeigen, nicht auf die Bytes.
- **kopie** (Default sonst, bisheriges Verhalten): Bytes nach `raw/fassungen/<id>/<hash12><endung>`.
- **inhalt**: nur Prüfsumme (des Originals) und der extrahierte Inhalt als Markdown in `raw/` — für Originale, die nicht dauerhaft erreichbar, aber zu groß für eine Kopie sind.

Der Modus steht pro Eintrag als `ablage:<modus>` in `.local/externe-quellen.txt` (gitignored, rückwärtskompatibel: alte Zeilen ohne das Token gelten weiter) und kann pro Ingest-Lauf mit `./brain fassungen --ablage <modus>` überschrieben werden. `referenz` ohne `extern:…`-Original wird abgelehnt, damit keine Bytes verloren gehen.

## Nachtrag: Referenz-Modus produktiv und LFS-Realität (Spec #195, Ticket #200)

Der Referenz-Modus ist im Pilot-Brain `global-knowledge` produktiv ausgerollt: Alle 65 Fassungen mit erreichbarem externem Original wurden auf `ablage: "referenz"` umgestellt und ihre Bytes aus `raw/` entfernt (`raw/` schrumpft von 3.9 G auf Register-Größe, ~24 K). Per `git filter-repo --path-glob 'raw/fassungen/*' --invert-paths` wurde `raw/fassungen/**` aus der gesamten Historie genau dieses Brains entfernt und per Force-Push auf dessen Nextcloud-Remote veröffentlicht; andere Brains bleiben unangetastet. Fassungen ohne erreichbares Original bleiben Kopie in `raw/` (Belege bleiben nachprüfbar); einzelne Referenz-Fassungen lassen sich bei Bedarf mit `./brain fassungen --materialisieren <id>` retten (Ticket #199). Belege und Fassungs-IDs bleiben beim Moduswechsel gültig, keine Wiki-Seite ändert sich.

Zur LFS-Konfiguration: Das ursprüngliche „per Git LFS in `raw/` kopiert“ war nie konfiguriert worden. Die tatsächliche Konfiguration steht seit Ticket #199 in der Engine-Vorlage (`llm-wiki/vorlage/.gitattributes`: `raw/** filter=lfs diff=lfs merge=lfs -text`) und greift damit in jedem neu angelegten Brain für künftige Kopien im Modus `kopie`. Im Referenz-Modus gelangen ohnehin keine Bytes ins Repo, dort ist LFS gegenstandslos.

Damit ist die ursprünglich verworfene Option „nur Prüfsumme, keine Kopie“ doch nachprüfbar geworden: nicht durch eine Kopie im Repo, sondern durch das versionierte externe Original, das der Lese-Seam on-demand auflöst und per Prüfsumme verifiziert.
