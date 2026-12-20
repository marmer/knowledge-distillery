# Wissensbasis

Eine von einem LLM gepflegte Wissensbasis zu einem Projekt oder Kunden, aufgebaut nach Karpathys LLM-Wiki-Muster. Der wiederverwendbare **Unterbau** wird von den **Fachinhalten** getrennt gehalten, damit für neue Projekte mit neuem **Ziel** ein leeres Wiki angelegt werden kann.

Dieses Glossar ist das **technische Glossar des Unterbaus**. Begriffe der Fachdomäne stehen im **Wiki**: Fachbegriffe im Bereich `fachbegriffe/`, Namen von Systemen und Komponenten auf deren Komponenten-Seiten — dort jeweils mit erkennbaren Synonym-, Homonym- und Schreibvarianten.

## Language

### Schichten

**Quelle**:
Ein Dokument, auf das sich die Wissensbasis stützt, entweder im Projekt abgelegt oder als Verweis auf eine Datei außerhalb, die sich weiter ändern kann.
_Avoid_: Datei, Input, Dokument (allein)

**Externe Quelle**:
Eine **Quelle** außerhalb des Repos (Datei oder Ordner, z. B. ein synchronisierter Ordner), die nur lokal mit neutralem Namen eingetragen und nur gelesen wird; ins Repo kommen nur ihre **Fassungen**, nie ihr Pfad.
_Avoid_: Link, Verknüpfung, Remote-Quelle

**Herkunft**:
Das Original einer **Quelle** in einer **externen Quelle**, auf das ihr Eintrag im Quellenregister zeigt; ist sie nur als Kopie in `raw/` erfasst, ist ihre Herkunft unbekannt (ein **Hinweis**).
_Avoid_: Ursprung, Provenienz

**Kennung**:
Der neutrale, sprechende Kurzname einer **Quelle** im Quellenregister (a-z, 0-9, „-“); er steht für sie in Belegen und Tickets, nie ihr Pfad.
_Avoid_: ID (allein), Dateiname, Pfad

**Fassung**:
Ein durch seine Prüfsumme bestimmter, unveränderlicher Stand einer **Quelle**; jede erkannte Änderung erzeugt eine neue **Fassung**, ältere bleiben erhalten.
_Avoid_: Version, Revision, Snapshot

**Ablage**:
Wo die Bytes einer **Fassung** liegen: `kopie` (vollständige Kopie in `raw/`), `referenz` (nur Prüfsumme und Pointer auf das externe Original, die Bytes bleiben extern) oder `inhalt` (nur Prüfsumme und extrahierter Inhalt); fehlt das Feld im Quellenregister, gilt `kopie`.
_Avoid_: Speicherort, Modus (allein)

**Locator**:
Portabler Verweis auf das Original einer **Quelle** im Quellenregister — URL, DOI, ISBN oder relativer Pfad ab Nextcloud-Root; absolute lokale Pfade sind nicht erlaubt, damit das Repo portabel bleibt.
_Avoid_: Pfad, Adresse, Link (allein)

**Lese-Seam**:
Die eine Nahtstelle, über die Fassungs-Bytes gelesen werden (`liesFassung`/`istFassungErreichbar`): je nach **Ablage** als Kopie aus `raw/` oder on-demand vom externen Original (per Prüfsumme verifiziert); keine Byte-Call-Site liest am Ablageort vorbei.
_Avoid_: Direktzugriff, datei lesen

**Schreib-Seam**:
Die eine Nahtstelle, über die eine neue **Fassung** abgelegt wird (`legeFassungAb`): je nach **Ablage** als Referenz (keine Bytes ins Repo, nur Prüfsumme und Pointer auf das externe Original; Default bei `extern:…`), als Kopie in `raw/` oder als extrahierter Inhalt; der Modus steht pro Eintrag in `.local/externe-quellen.txt` (`ablage:<modus>`) und kann pro Ingest-Lauf mit `--ablage <modus>` überschrieben werden.
_Avoid_: direkt speichern, Datei schreiben

**Format-Paket**:
Mehrere Dateien desselben Werks in verschiedenen Formaten (etwa EPUB und PDF), die die **Kuratierenden** lokal zusammenfassen: Eine **Hauptdatei** steht für das Werk, jede weitere Datei ist eine **Variante**. Nur die am besten lesbare Datei ist **Quelle**; die übrigen werden nie als eigene Quelle erfasst. Nicht zu verwechseln mit dem **Paket** (Menge von Quellen eines Ingest-Laufs).
_Avoid_: Paket (allein), Formatgruppe

**Auszugskopf**:
Die Kopfzeilen am Anfang des Auszugs einer **Fassung** mit Titel, Autor und Sprache aus den Metadaten des Dokuments, soweit es sie nennt; Quellen- und Personenseiten belegen diese Angaben daraus.
_Avoid_: Metadatenblock, Header

**Rohquelle**:
Die abgelegte Kopie einer **Fassung**, die nur gelesen und nie verändert wird und auf die **Wiki**-Seiten als Beleg verweisen.
_Avoid_: Raw-Datei, Original

**Wiki**:
Die vom LLM geschriebene und gepflegte Sammlung verlinkter Markdown-Seiten, die das Wissen aus den **Rohquellen** verdichtet.
_Avoid_: Vault, Bundle (außer im OKF-Kontext)

**Schema**:
Die Anweisungsdatei, die dem LLM Aufbau, Konventionen und Abläufe des **Wikis** vorgibt.
_Avoid_: Prompt, Config

**Beleg**:
Ein Verweis von einer Aussage im **Wiki** auf eine Stelle (Seite oder Abschnitt) einer **Rohquelle**, der beim Hinzufügen einmal inhaltlich geprüft wird.
_Avoid_: Zitat, Quellenangabe, Referenz

**Vertrauensstufe**:
Berechnete Einstufung einer Seite nach OKF §5.3: ungeprüft (kein aktueller `verified`-Eintrag), maschinell bestätigt (aktuelle Einträge, keiner mit `human:`) oder von Menschen geprüft (mindestens ein aktueller `human:`-Eintrag). Ein Eintrag ist aktuell, wenn sein Zeitpunkt nicht vor `generated.at` liegt. Wird nie gespeichert.
_Avoid_: Prüfstatus (das ist die Liste `verified`)

**Ablösung** (`status: deprecated`, `superseded_by`):
Eine ersetzte Seite trägt `status: deprecated` und `superseded_by` (Pfad der Nachfolgerin mit führendem `/`, ab Wurzel von `content/`; OKF §5.4, §6.2). Setzen nur die Kuratierenden. Bei Verschiebung oder Umbenennung bleibt am alten Pfad eine kurze ersetzte Seite.
_Avoid_: Löschung, Archivierung

**Verfallsdatum** (`stale_after`):
Absoluter Zeitpunkt (RFC 3339, oder nur Datum als Beginn des Tages in UTC), ab dem eine Seite neu geprüft werden soll. Erreicht heißt „neu prüfen“, nicht „falsch“. Wird nie erfunden: nur wenn Quelle oder Ziel-Seite einen Gültigkeitszeitraum oder ein Prüfdatum nennen.
_Avoid_: Ablaufdatum, Gültigkeit

**Belegeinheit**:
Ein Absatz, Listenelement oder eine Tabellenzeile einer Fach- oder Quellenseite, die eine Fußnote tragen muss (Ausnahmen: Schema, „Belegabdeckung“, u. a. Überschriften, Callouts, reine Linklisten, Einleitung und Abschnitt „Überblick“).
_Avoid_: Aussage (die Aussage ist der Inhalt, die Einheit die Stelle im Text)

**Transkription**:
Der vom Agenten wörtlich abgeschriebene Text eines Bildes (Flipchart, Moderationswand, Skizze), versioniert neben dessen **Fassung** abgelegt; sie ist der Text, gegen den **Belege** auf das Bild geprüft werden.
_Avoid_: OCR, Bildbeschreibung, Abschrift (allein)

**Bildlastig**:
Hinweis zu einer Folie oder PDF-Seite, die fast nur aus einem Bild besteht und keine **Transkription** hat; ihr Inhalt fehlte sonst still im **Wiki**.
_Avoid_: Bildseite, Scan

**Verweis**:
Ein Link zwischen zwei **Wiki**-Seiten, dessen Ziel existieren muss.
_Avoid_: Link (allein), Referenz, Wikilink

**Prüfkorb**:
Die Übersicht im **Wiki** über alle offenen Widersprüche (zwischen oder innerhalb von **Quellen**) und nicht belegbaren Aussagen, die die **Kuratierenden** entscheiden müssen; die Widersprüche selbst stehen an der betroffenen Aussage.
_Avoid_: Konfliktliste, Inbox

**Widerspruchsmarke** (kurz **Marke**):
Die maschinenlesbare Markierung direkt an einer Aussage im **Wiki**, die die **Kuratierenden** entscheiden müssen: ein Widerspruch zwischen oder innerhalb von **Quellen** oder eine Aussage ohne tragenden **Beleg**. Jede Marke trägt eine feste **Marken-Kennung** (`W-<nr>` bzw. `U-<nr>`, vergeben von `./brain marken-kennung`, nie wiederverwendet); Marken gleicher Kennung gehören zusammen. Aus allen Marken entsteht der **Prüfkorb**.
_Avoid_: Konfliktmarker, Flag, Todo

**Marken-Kennung**:
Die feste Kennung einer **Widerspruchsmarke**: `W-<nr>` bei Widerspruch, `U-<nr>` bei nicht belegter Aussage. Die nächste freie Nummer vergibt `./brain marken-kennung <art>`; sie wird im Markenregister (`raw/markenregister.json`) festgehalten und nie doppelt vergeben oder nach dem Auflösen einer Marke wiederverwendet.
_Avoid_: ID (allein), Laufnummer

**Protokolleintrag**:
Eine eigene Datei je Ingest-Lauf unter `protokoll/` (`./brain protokoll`), aus denen `./brain aufbereiten` `content/log.md` erzeugt, damit parallele Sessions nicht kollidieren.
_Avoid_: Logzeile, Log-Eintrag von Hand

### Wiederverwendung

**Unterbau**:
Alles Fachneutrale, was beim **Wiki anlegen** erhalten bleibt: **Schema**, Skills, Werkzeuge und die **Wiki-Oberfläche**; unabhängig davon, mit welchem Agenten oder Modell gearbeitet wird.
_Avoid_: Framework, Template, Engine

**Wiki-Oberfläche**:
Die Weboberfläche, die das **Wiki** zum Lesen darstellt und selbst nichts schreibt.
_Avoid_: Viewer, Frontend, Quartz (als Begriff)

**Init**:
Der Ablauf nach dem **Wiki anlegen**, der im Gespräch mit den **Kuratierenden** das **Ziel** und die **Perspektive** des neuen Projekts festlegt.
_Avoid_: Setup, Onboarding

**Wiki anlegen**:
Der Ablauf, der ein neues **Brain** im aktuellen Format anlegt (Konfiguration, Gerüst, Skill-Stubs, Launcher, Vorlage-AGENTS.md; kein Engine-Code, kein arc42).
_Avoid_: Kopieren, Export, Klonen, Fork

**Kuratierende**:
Die Person, die **Quellen** auswählt, **Ingests** startet und **Wiki**-Seiten prüft; sie verantwortet allein, welche Inhalte an welches Modell gehen.
_Avoid_: Kuratorin, User, Nutzer, Admin

**Perspektive**:
Die Rolle, aus deren Sicht das **Wiki** genutzt wird, z. B. Software- oder Solution-Architekt; sie bestimmt zusammen mit dem **Ziel**, welches Wissen wichtig ist.
_Avoid_: Persona, Zielgruppe

**Fachinhalte**:
Alles Projekt- oder Kundenspezifische (**Rohquellen**, **Wiki**-Seiten, **Ziel**), das beim **Wiki anlegen** zurückbleibt.
_Avoid_: Daten, Content

**Ziel**:
Das Ergebnis, auf das eine Wissensbasis in einem Projekt hinarbeitet, z. B. ein Modernisierungsvorschlag als Angebot.
_Avoid_: Use Case, Auftrag

**Ziel-Stand**:
Ein Zähler auf der Ziel-Seite, der steigt, wenn sich das **Ziel**, die **Perspektive**, die Bereiche oder die Anweisungen für den **Ingest** inhaltlich ändern (nicht bei reinen Umformulierungen oder Offenen Fragen); jede Quellenseite vermerkt den Ziel-Stand, unter dem sie ingestiert wurde.
_Avoid_: Version des Ziels, Zieldatum

**arc42-Bereich**:
Der Wissensbereich `content/arc42/` mit den zwölf deutschen Kapiteln der arc42-Architekturdokumentation als **Kapitel-Baum** (ein Ordner je Kapitel); jede Seite trägt ihr Kapitel im Frontmatter, die Übersicht zeigt je Kapitel Seiten, Belegeinheiten und ob es leer ist.
_Avoid_: Architekturdokument, arc42-Dokument (als eine Datei)

**Deckungsurteil**:
Das Urteil (`belegt`, `dünn`, `leer`) mit Lücken und Zeitpunkt im Frontmatter einer Seite eines **arc42-Bereich**-Kapitels, gemessen an den Prüffragen und am **Ziel**; veraltet, wenn eine Kapitelseite jünger ist.
_Avoid_: Reifegrad, Vollständigkeit (absolut)

**Kapitel-Baum**:
Die zwölf festen Kapitelordner des **arc42-Bereich**s unter `content/arc42/` (`NN-<name>/`), mit Unterordnern je Thema; Grundlage für Übersicht und Kennzahlen.
_Avoid_: Gliederung, Kapitelstruktur

### Entkopplung von Unterbau und Fachinhalten

**Engine** (Knowledge Distillery):
Das Programm des **Unterbaus** (Werkzeuge, Skills, **Wiki-Oberfläche**), das ein **Brain-Repo** liest und bearbeitet; es enthält selbst keine **Fachinhalte**. Der Name des Repos und des Produkts ist **Knowledge Distillery**: Sinnbildlich füllt sie viele kleine Gehirne, die **Brains**. Der Befehl heißt weiter `./brain`.
_Avoid_: Framework, Backend, Unterbau-Kopie

**Brain-Repo**:
Das Repo einer Wissensbasis mit den **Fachinhalten** und ihrer Konfiguration, aber ohne Engine-Code; das Dokument zum Programm **Engine**.
_Avoid_: Wiki-Repo, Inhalts-Repo, Instanz

**Format-Version**:
Die Nummer im **Brain-Repo**, die festlegt, in welchem Aufbau und mit welchen Namen die **Engine** das Brain liest und schreibt; der einzige Vertrag zwischen **Engine** und **Brain-Repo**. Die **Engine** liest Brains im aktuellen und im vorherigen Format, schreibt aber nur im aktuellen.
_Avoid_: Schema-Version, Release, Engine-Version

**Migration**:
Der ausdrückliche, nie automatische Schritt, der ein **Brain-Repo** auf die aktuelle **Format-Version** hebt und dabei genau einen Commit erzeugt.
_Avoid_: Update, Upgrade, Konvertierung

**Launcher**:
Das winzige Skript im **Brain-Repo**, das genau zwei Dinge kann: das Brain auf diesem Rechner einrichten und die **Engine** mit der Brain-Wurzel starten; es enthält keine Fachlogik. Die **Engine** findet er über die **Engine-Datei**.
_Avoid_: Wrapper, Startskript

**Engine-Datei**:
Die ignorierte, rechnerspezifische Datei im **Brain-Repo** (`.brain/engine.yaml`), die festhält, wo die **Engine** liegt (Felder `typ`, vorerst nur `pfad`, und `pfad`); `einrichten` schreibt sie.
_Avoid_: Engine-Pin, Engine-Version

**Host-Hälfte**:
Der Teil von `./brain` der **Engine**, der auf dem Rechner vor dem Start des Werkzeug-Containers läuft; er richtet rechnerspezifischen Zustand selbst ein (Pre-Commit-Hook, **Completion**) und meldet das einmal. Auch der **Launcher** eines **Brain-Repos** landet über sie, weil er die **Engine** startet.
_Avoid_: Wrapper, Vorspann

**Completion**:
Die Tab-Vervollständigung von `./brain` in Bash für Befehle, Optionen und Argumente (Skill-Namen, Brain-Namen aus der **Registry**); sie läuft ohne Container und ohne Docker. Die **Host-Hälfte** installiert sie beim ersten Aufruf außerhalb des Repos und zieht sie über eine Versionsnummer nach, überschreibt aber nie eine neuere.
_Avoid_: Autovervollständigung, Shell-Integration

**Registry**:
Die Liste der **Brain-Repos**, die die **Wiki-Oberfläche** kennt, mit Name, Wurzel, **Brain-Port** und optionaler Gruppe; Brains sind standardmäßig voneinander isoliert, nur Brains derselben Gruppe dürfen gemeinsam durchsucht werden. Rechnerspezifisch und für alle Engine-Klone auf dem Rechner gemeinsam (ADR 0008). `./brain anlegen` und `./brain einrichten` tragen ein Brain ein (Name aus `--name`, Titel der Oberfläche oder Ordnername; gleiche Wurzel: unverändert, Name bei anderer Wurzel belegt: Ablehnung), `./brain liste` zeigt die Einträge. Die Isolationsregel steht an genau einer Stelle (`darfGemeinsam`).
_Avoid_: Verzeichnis, Katalog, Portal (das **Portal** ist die Seite über der Registry, nicht die Liste)

**Portal**:
Die Einstiegsseite der **Wiki-Oberfläche** über alle Brains der **Registry**: zeigt je Brain den **Oberflächen-Zustand** und startet, stoppt und öffnet dessen Oberfläche; ein gestopptes Brain startet beim Öffnen und zeigt bis zur Bereitschaft seinen Zustand. Das Portal schreibt keine Wiki-Inhalte, es steuert nur die Oberflächen der Brains. Brains außerhalb des Versionsfensters oder mit ungültiger Oberflächen-Konfiguration erscheinen mit Hinweis statt Link; die **Beispiel-Instanz** steht immer als eigene Karte da. Gemeinsame Suche über Brains gehört nicht dazu.
_Avoid_: Registry (das ist die Liste, nicht die Seite), Startseite

**Supervisor**:
Der Teil des **Portals**, der die Oberflächen der Brains startet, stoppt und beobachtet und deren **Oberflächen-Zustand** festhält; er ist die einzige Quelle dieses Zustands.
_Avoid_: Wächter, Prozessmanager

**Oberflächen-Zustand**:
Der Zustand der **Wiki-Oberfläche** eines Brains im **Portal**: gestoppt, startet, läuft oder abgestürzt (mit Ursache). Ein abgestürztes Brain startet nie von selbst neu, sondern nur nach einer Dateiänderung im Brain (entprellt, bei wiederholten Fehlstarts mit Backoff) oder per Knopf.
_Avoid_: Status, Health

**Startfrist**:
Die Zeit, die der **Supervisor** einem startenden Brain bis zur Bereitschaft einräumt, bevor er den Prozess beendet und das Brain als abgestürzt meldet („Start nicht rechtzeitig bereit“); Standard 120 s, pro Brain über `oberflaeche.startFristSekunden` in der Brain-Konfiguration anhebbar. Große Brains brauchen mehr, weil die Wiki-Oberfläche (Quartz 5) serverseitig erst nach dem vollen Build antwortet.
_Avoid_: Timeout (allein), Wartezeit, Frist (allein)

**Brain-Port**:
Der Port, unter dem die **Wiki-Oberfläche** eines Brains erreichbar ist; ein Brain bekommt ihn beim Einrichten, er steht in der **Registry** und bleibt danach stabil, damit Lesezeichen halten. Ein belegter Brain-Port führt zu einer Meldung, nie zum stillen Ausweichen.
_Avoid_: Oberflächen-Port, Wunsch-Port

**Autostart**:
Das optionale Feld `autostart` eines Eintrags der **Registry**: Ein Brain damit startet beim Start des **Portals** mit, alle anderen beim Öffnen. Der Schalter dafür steht im **Portal** (Einstellungen des Brains) und ist, wie `./startBrainUI.sh --dauerhaft` (Portal mit Neustartregel), in ADR 0009 beschrieben.
_Avoid_: Autorun, Dienst

**Skill-Stub**:
Der Platzhalter eines Skills im **Brain-Repo** (`.agents/skills/<name>/SKILL.md` als echte Datei, `.claude/skills/<name>` als Softlink `../../.agents/skills/<name>` darauf, wie in der Engine): nur Name, Beschreibung und der Verweis auf `./brain skill <name>`; die Anleitung samt Hilfsdateien liefert die **Engine** in ihrer Version. `einrichten` und `stubs` erzeugen Stubs und Links (und stellen alte echte Stub-Ordner unter `.claude/skills` um), `pruefen` meldet veraltete oder fehlende.
_Avoid_: Skill-Kopie, Platzhalter-Skill

**Beispiel-Instanz**:
Ein vollständiges, rein erfundenes **Brain-Repo** im **Engine-Repo** (`beispiele/<name>/`), das zeigt, wie ein Brain im aktuellen Format aussieht und wie man damit arbeitet; es liegt in einem eigenen Ordner und wird der **Engine** über `BRAIN_WURZEL` übergeben, enthält aber keine echten **Fachinhalte**.
_Avoid_: Demo, Muster-Wiki, Fixture (Fixtures sind eingefrorene Testdaten ohne Erzählung)

**Changelog der Beispiel-Instanz**:
Die Datei `CHANGELOG.md` einer **Beispiel-Instanz**, die die Änderungen der **Engine** (neueste oben) aus den gemergten Pull Requests zeigt; `./brain aufbereiten` erzeugt sie aus `changelog-daten.json`, `./brain pruefen` meldet einen veralteten Stand. Nie von Hand bearbeiten.
_Avoid_: Release Notes, Versionshistorie

### Rollen

**Orchestrator**:
Die Instanz, die einen **Ingest** steuert: **Quellen** ordnen und den **Kuratierenden** zur Auswahl vorlegen, **Schreiber** und **Prüfer** delegieren und erst nach Freigabe des **Prüfers** mergen.
_Avoid_: Koordinator, Controller, Manager

**Schreiber**:
Die Rolle, die im **Ingest** die Seiten schreibt, **Fassungen** einarbeitet und **Befunde** umsetzt; zu jeder Zeit schreibt genau ein **Schreiber**.
_Avoid_: Autor, Editor

**Prüfer**:
Die Rolle, die die Arbeit eines **Schreibers** gegen die **Rohquelle** und das **Ziel** prüft; er liest nur und meldet **Befunde**, er ändert selbst nichts.
_Avoid_: Reviewer, Tester

**Vier-Augen-Prinzip**:
Die Regel, dass **Prüfer** und **Schreiber** verschiedene Instanzen sind: Wer prüft, schreibt nicht; wer schreibt, prüft nicht selbst.
_Avoid_: Selbstprüfung, Peer-Review

### Testqualität

**Positivliste**:
Die Bereiche des Unterbaus, die Mutation Testing unterliegen (Prüfregeln, Hinweisregeln, Datums- und Stufenlogik im Wiki-Modul); jede Quelldatei dort ist entweder einer Testzuordnung zugeordnet oder mit Begründung ausgeschlossen.
_Avoid_: Whitelist, Abdeckungsliste, Scope

**Quelle→Test-Zuordnung**:
Die Angabe in `llm-wiki/test-stryker-mapping.json`, welche Testdateien eine Quelldatei der **Positivliste** prüfen; nur diese Tests laufen, wenn Stryker die Datei mutiert.
_Avoid_: Mapping (allein), Testauswahl, Coverage

**Wochenlauf**:
Der sonntägliche Lauf des Mutation Testings über die ganze **Positivliste**; er meldet überlebende Mutanten und tote Einträge der Zuordnung, blockiert aber nie. Der **Handlauf** ist seine Auslösung per Hand mit einer Dateiliste (`dateien`): je genannter Datei ein Job, nur diese Dateien, ohne tote Einträge.
_Avoid_: Nachtlauf, Nightly, Vollprüfung

### Abläufe

**Puffer (Cache)**:
Zwischengespeicherte Befunde eines Befehls (`./brain pruefen`, `./brain hinweise`), pro Seite keyed über einen Inhalts-Hash der Seite (inkl. ihrer Quell-Dateien), den Befehlsnamen und die Auswertung. Nur geänderte Seiten und Seiten mit Verweis auf eine geänderte Seite werden neu gerechnet; bei unverändertem Brain liefern wiederholte Läufe das gepufferte Ergebnis. Liegt in `.brain/` und ist nicht versioniert.
_Avoid_: Cache (als Fachbegriff allein), Zwischenspeicher (unspezifisch)


**Ingest**:
Der Ablauf, der eine **Rohquelle** liest und ihr Wissen in das **Wiki** einarbeitet.
_Avoid_: Import, Upload, Indexierung

**Paket**:
Die Menge von **Quellen**, die ein Ingest-Lauf zusammen behandelt: benannt von den **Kuratierenden** oder gegeben durch den Entstehungskontext (etwa Aufzeichnung samt zugehörigem Transkript oder die Quellen eines Termins). Ein **Schreiber**-Lauf behandelt genau ein Paket; Quellen aus getrennten Entstehungskontexten gehören in getrennte Pakete.
_Avoid_: Batch, Sammel-Lauf, Einheit

**Nach-Ingest**:
Ein **Ingest** einer schon erfassten, unveränderten Fassung unter einem neuen **Ziel-Stand**, der nur ergänzt, was unter dem neuen **Ziel** wichtig geworden ist.
_Avoid_: Re-Ingest, Neu-Ingest

**Query**:
Eine Frage an das **Wiki**, deren gute Antworten als neue **Wiki**-Seiten zurückfließen können.
_Avoid_: Suche, Prompt

**Lint**:
Die Gesundheitsprüfung des **Wikis** auf Widersprüche, veraltete Aussagen, verwaiste Seiten und Lücken.
_Avoid_: Validierung, Check

**Befund**:
Ein Fund der Beleg- und Zielprüfung (`./brain pruefen` oder **Prüfer**), der behoben werden muss, bevor der **Orchestrator** merged; im Gegensatz zum **Hinweis** hält er auf.
_Avoid_: Fehler, Mangel, Issue

**Hinweis**:
Ein Fund des **Lint**-Skripts (`./brain hinweise`), der kein Fehler ist, etwa eine verwaiste Seite, eine veraltete Antwortseite oder eine Quelle mit unbekannter Herkunft; anders als ein Befund von `./brain pruefen` hält er nichts auf.
_Avoid_: Warnung, Befund

**Retro**:
Die Rückschau während oder nach einem **Ingest** auf den **Prozess**: etwa Qualität, Laufzeit, Stabilität, Tokenverbrauch, Steuerung und Zugang, aus der Verbesserungen am **Unterbau** folgen; sie bewertet nicht Seiteninhalte, sondern den Ablauf – die Lint-Stichprobe liefert ihr dazu Material.
_Avoid_: Review, Auswertung, Rückwärts-Prüfung

**Ziel-Prüfung**:
Die Prüfstufe im **Ingest**, die jede neue Aussage am **Ziel** misst: Steht sie an dem Ort, den die Ziel-Seite dafür vorsieht, und fehlt nichts Ziel-relevantes im Auszug?
_Avoid_: Relevanzprüfung, Plausibilitätsprüfung

**Prüfschleife**:
Der Zyklus aus **Befund**, Nachbesserung durch den **Schreiber** und erneuter Prüfung durch den **Prüfer**, bis dieser freigibt oder der **Befund** eskaliert.
_Avoid_: Korrektur-Loop, Iteration

**Rückwärts-Prüfung**:
Die Prüfung bereits gemergter Quellen durch unabhängige **Prüfer**; ihre **Befunde** laufen als Fix über den **Schreiber**.
_Avoid_: Retro-Prüfung, Nachprüfung
