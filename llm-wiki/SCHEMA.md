# Schema des Wikis (v31)

Konventionen für Seiten, Belege und Bereiche. Gilt für jeden Agenten und jedes Modell. Projektspezifisches (Ziel, Perspektive, Schwerpunkte) steht nie hier, sondern auf der Ziel-Seite `content/ziel.md`, sobald es sie gibt. Begriffe: `GLOSSARY.md`.

## Ablageorte

```text
raw/                       Quellen (von den Kuratierenden abgelegt)
raw/fassungen/<quelle>/    Fassungen: unveränderliche Kopien, nie bearbeiten; daneben Transkriptionen von Bildern, Folien und PDF-Seiten
raw/quellenregister.json   Quellenregister: schreibt nur ./brain fassungen
raw/markenregister.json    Markenregister (höchste vergebene Kennung je Art): schreibt nur ./brain marken-kennung
.local/externe-quellen.txt externe Quellen: Name → echter Pfad (nur lokal, nie versioniert)
.brain/auszuege/            Auszüge mit Stellenmarken: erzeugt ./brain auszug, je Fassung und
                           Adapter-Version (nicht versioniert)
.brain/entwurf/             Entwürfe des Agenten zum Weiterverarbeiten (z. B. Transkriptionen vor
                           ./brain transkription): im Repo, damit der Container sie sieht, aber nicht versioniert
content/                   das Wiki (OKF-0.3-Bundle), gelesen von der Wiki-Oberfläche
content/**/index.md        erzeugt ./brain aufbereiten; nie von Hand schreiben
content/**/index-*/index.md Unter-Indizes großer Bereiche: erzeugt ./brain aufbereiten; nie von Hand schreiben
content/pruefkorb.md       Prüfkorb: erzeugt ./brain aufbereiten aus den Marken; nie von Hand schreiben
content/arc42/index.md     Übersicht des Bereichs arc42: erzeugt ./brain aufbereiten; nie von Hand schreiben
content/log.md             chronologisches Protokoll; erzeugt ./brain aufbereiten aus protokoll/; nie von Hand schreiben
CHANGELOG.md              Changelog der Engine (nur Beispiel-Instanzen): erzeugt ./brain aufbereiten aus changelog-daten.json, neueste oben; nie von Hand schreiben. Die Daten holt `node dev/changelog-holen.ts <wurzel>` (braucht `gh`) aus den gemergten Pull Requests mit Ticket; `pruefen` meldet einen veralteten Changelog (`changelog-aktuell`)
protokoll/                 ein Protokolleintrag je Ingest oder Lint (<JJJJ-MM-TT>T<hhmmss>Z-<kürzel>.md); legt ./brain protokoll an
content/retro/             Retro-Seiten; schreibt der Skill brain-retro
```

Alles Festlegbare erledigt `./brain` (Hilfe: `./brain --help`). Dateien unter `raw/` und `index.md` werden nie von Hand geändert. `.brain/` ist als Ganzes gitignored: Alles darin ist Zwischenstand und jederzeit neu erzeugbar. Der Auszug-Cache in `.brain/auszuege/` gilt je Fassung **und Adapter-Version**: Der Kopf jedes Auszugs nennt Adapter und Version (`adapter=<name> v<n>`); passt die Version nicht zum aktuellen Adapter, wird der Auszug neu erzeugt. Adapter, deren Extraktionslogik sich ändert, erhöhen ihre `version`.

Skills rufen für Werkzeuglogik (Fassungen, Auszüge, Prüfungen, Vergleiche, abgeleitete Seiten) nur `./brain` auf. Direkt erlaubt sind daneben nur Standardwerkzeuge ohne Wiki-Logik: `git` für die Versionierung und `date -u` für die Zeitmessung (ADR 0002, Nachtrag).

Der Unterbau selbst ist TypeScript ohne Build-Schritt. `./brain typecheck [<pfad>]` prüft ihn mit `tsc` ohne Ausgabe (Typfehler mit Datei und Zeile, Exit-Code ≠ 0); `./brain test` führt ihn vor dem Stil und den Tests aus (ADR 0005, Nachtrag).

Stil und Formatierung des Unterbaus (TypeScript und JSON, Biome) und der Python-Tests (ruff) prüft `./brain stil [<pfad>…] [--korrigieren]` mit Datei und Zeile je Verstoß; ohne `--korrigieren` ändert es nichts, Fachinhalte (`content/`, `raw/`) fasst es nie an. Einrückung, Zeilenende und Zeichensatz aller Dateien legt `.editorconfig` fest und passt zu den Einstellungen in `llm-wiki/biome.json` und `tests/ruff.toml`. `./brain test` führt Typecheck, Stil und Tests in dieser Reihenfolge aus. Der Pre-Commit-Hook `.githooks/pre-commit` wendet `./brain stil` auf die gestageten, nicht fachlichen Dateien an; `./brain` setzt `core.hooksPath` beim ersten Aufruf im Klon selbst, sofern er nicht gesetzt ist (Rückbau: `git config --unset core.hooksPath`).

## Seitenformat

Jede Seite in `content/` außer `index.md` und `log.md` ist ein OKF-0.3-Concept: YAML-Frontmatter, dann Markdown (CommonMark, GFM-Tabellen, Fußnoten).

```yaml
---
type: quelle                    # Pflicht: Seitentyp (siehe Seitentypen)
title: Workshop Zielbild        # Pflicht: erscheint im Index
description: Ein Satz, worum es geht.   # Pflicht: erscheint im Index
sources:                        # Pflicht: Liste der Belegstellen, darf leer sein
  - id: workshop-zielbild-1-2   # Label der Fußnote, eindeutig je Seite
    resource: raw/fassungen/workshop-zielbild/3f2a9c0d1e4b.md   # Fassung, relativ zum Repo
    title: Workshop Zielbild
    x-brain-stelle: Abschnitt 1.2  # Stelle aus dem Auszug (Seite, Folie, Abschnitt, Blatt)
generated:                      # Pflicht: wer die Seite zuletzt erzeugt hat
  by: <agent>/<modell>          # z. B. claude-code/claude-sonnet-5-5, opencode/<modell>
  at: 2026-12-08T10:00:00Z
x-brain-skill: brain-ingest/v7         # Skill und Version, mit der die Seite entstand
---
```

- Skill-Stubs im Brain: Je Engine-Skill liegt der Stub als echte Datei unter `.agents/skills/<name>/SKILL.md` und `.claude/skills/<name>` ist ein Softlink `../../.agents/skills/<name>` darauf (wie in der Engine); `./brain stubs` erzeugt beides und stellt alte echte Stub-Ordner unter `.claude/skills` um, `./brain pruefen` meldet Abweichungen (Regel `skill-stubs`). Eigene Skills des Brains liegen als weitere Ordner daneben.
- Skill-Namen: Alle Engine-Skills tragen den Präfix `brain-` (`brain-ziel`, `brain-ingest`, `brain-query`, `brain-anlegen`, `brain-einrichten`, `brain-arc42`, `brain-lint`, `brain-retro`). Seiten, die mit den früheren Namen entstanden (`init`, `ingest`, `query`, `wiki-anlegen`, `wiki-arc42`, `wiki-lint`, `wiki-retro`), behalten sie als Verlaufsangabe in `x-brain-skill`; `./brain pruefen` prüft den Wert nicht auf einen bestimmten Namen und akzeptiert alte wie neue.
- Prüfstatus: `verified` ist eine Liste von `{by, at}`. Nur Kuratierende tragen sich mit `by: human:<kürzel>` ein (Kürzel aus Buchstaben, Ziffern, `.`, `_`, `-`), `at` ist der Zeitpunkt der Prüfung (ISO 8601, UTC). Ein Agent setzt `verified` nie. `./brain pruefen` meldet Einträge in anderer Form (Befund `verified-form`).
- **Vertrauensstufe** (berechnet, nie von Hand gesetzt; OKF §5.3): `./brain aufbereiten` schreibt sie lesbar auf Deutsch als abgeleitetes Feld `vertrauensstufe` in jede Inhaltsseite (ohne Index, Log, Prüfkorb und Retro, ohne Frontmatter nichts) und überschreibt einen von Hand gesetzten Wert; die Oberfläche zeigt das Feld in den Seiteneigenschaften. Nach einer Änderung von `verified` oder `generated` also `./brain aufbereiten` ausführen.
  - Die Wurzel-`index.md` trägt `okf_version` nur im Kopf und zeigt im Text „OKF <Version>“ (von `aufbereiten` erzeugt; die Oberfläche zeigt auch das Feld).
  - Regel: Ein `verified`-Eintrag ist aktuell, wenn sein `at` gleich oder später als `generated.at` liegt (oder `generated` fehlt). Kein aktueller Eintrag: `ungeprüft`. Aktuelle Einträge ohne `human:` (auch `team:`, `process:`): `maschinell bestätigt`. Mindestens ein aktueller `human:`-Eintrag: `von Menschen geprüft`.
  - `./brain kennzahlen` zählt die Inhaltsseiten je Stufe (`vertrauensstufen`: `ungeprueft`, `maschinell`, `menschlich`, `gesamt`; ohne Index, Log, Prüfkorb und Retro).
  - Die Regel steht nur in `llm-wiki/src/wiki/vertrauen.ts`.
- Optional `status` (OKF: `draft` | `stable` | `deprecated`): setzen nur die Kuratierenden. Die Oberfläche zeigt `type`, `status`, `generated`, `verified`, `stale_after`, `superseded_by`, `vertrauensstufe` und (auf der Startseite) `okf_version` lesbar an.
- Optional `stale_after` (Verfallsdatum, OKF §5.5): absoluter Zeitpunkt nach RFC 3339 (`2027-01-01T00:00:00Z`) oder nur Datum (`2027-01-01`, gilt als Beginn des Tages in UTC); leer oder fehlend heißt nicht gesetzt. Ist das Datum erreicht, nennt `./brain hinweise` die Seite (Hinweis `stale-after`: neu prüfen, nicht falsch); ein nicht lesbarer Wert ist ein Befund von `./brain pruefen` (`stale-after-form`) und gilt nie als frisch. **Ein Verfallsdatum wird nie erfunden:** `brain-ingest` setzt es nur, wenn Quelle oder Ziel-Seite einen Gültigkeitszeitraum oder ein Prüfdatum nennen; sonst setzen es die Kuratierenden. Die Oberfläche zeigt es an. Die Regel steht nur in `llm-wiki/src/wiki/verfall.ts`. Gilt für jede Seite, auch im arc42-Bereich.
- **Ablösung** (OKF §5.4, §6.2): Eine ersetzte Seite trägt `status: deprecated` und `superseded_by` (Pfad der Nachfolgerin mit führendem `/`, ab Wurzel von `content/`, z. B. `/komponenten/neu.md`); beides setzen nur die Kuratierenden, ein Agent nie. Bei Verschiebung oder Umbenennung bleibt am alten Pfad eine kurze `deprecated`-Seite mit `superseded_by` auf den neuen. `./brain pruefen` meldet einen unbekannten `status`-Wert (`status-wert`) und einen Nachfolger-Verweis auf eine nicht vorhandene Seite (`superseded-by-ziel`). `./brain hinweise` nennt eine ersetzte Seite ohne Nachfolgerin (`abgeloest-ohne-nachfolger`), einen Nachfolger-Verweis ohne `deprecated` (`nachfolger-ohne-deprecated`) und jede Inhaltsseite, die auf eine ersetzte Seite verweist (`verweis-auf-abgeloeste`). Die Regel steht nur in `llm-wiki/src/wiki/abloesung.ts`. Die Formprüfung gilt für jede Seite, die Hinweise zur Ablösung betrachten nur Inhaltsseiten. `./brain aufbereiten` setzt auf einer ersetzten Seite mit auflösbarem `superseded_by` einen abgeleiteten Hinweiskasten (`<!-- abgeleitet: ersetzt -->` und `> [!warning] Ersetzt durch [/pfad](/pfad)`) gleich nach dem Frontmatter und entfernt ihn wieder, wenn die Ablösung entfällt; nie von Hand bearbeiten.
- Ein `verified`-Eintrag gilt nur, solange sein `at` nicht vor `generated.at` liegt. Erzeugt ein Agent die Seite neu (neues `generated.at`, z. B. nach einer neuen Fassung), entfernt er die dann veralteten Einträge; die Prüfung bleibt in der Git-Historie. `./brain pruefen` meldet vergessene als Befund `verified-veraltet`.
- Zeiten (`generated.at`, `verified[].at`) werden gemessen (`date -u`), nie geschätzt. `./brain pruefen` meldet Zeiten, die mehr als fünf Minuten in der Zukunft liegen (Befund `zeitstempel-zukunft`).
- Eigene Felder heißen `x-brain-<name>` (Format 2; in Format 1 hießen sie `x-wiki-<name>`, `./brain migrieren` benennt sie um). Die Engine kennt die Feldnamen nur in `llm-wiki/src/felder.ts`, eingestellt auf das Format des geöffneten Brains. Unbekannte Felder bleiben beim Bearbeiten erhalten.
- Dateinamen: Kleinbuchstaben, Ziffern und `-`, Endung `.md`.

## Belege

Jede Aussage, die aus einer Quelle stammt, trägt einen Beleg: eine Fußnote, deren Label eine `sources[].id` derselben Seite ist.

```markdown
Der Workshop legte drei Ziele fest.[^workshop-zielbild-1-2]

[^workshop-zielbild-1-2]: Workshop Zielbild, Abschnitt 1.2 – Ziele
```

- Ein `sources`-Eintrag zeigt auf genau eine Fassung (`resource`) und eine Stelle (`x-brain-stelle`), nie auf Zeilen. Die Stelle wird aus der Stellenmarke des Auszugs übernommen, z. B. `[Stelle: Abschnitt 1.2 – Ziele]` → `Abschnitt 1.2`. Zulässig sind zwei Formen: die Kennung allein (`Abschnitt 1.2`, bevorzugt) oder Kennung, ` – ` und der Titel der Marke, genau wie dort geschrieben (`Abschnitt 1.2 – Ziele`, bei Kapiteln etwa `Kapitel 12.2 – Chapter 2 - Measuring Performance`). Ein abweichender Titel oder eine abweichende Kennung ist ein Befund (`stellen`).
- Zusammenfassen und Kürzen ist erlaubt, solange der Beleg auf die Stelle zeigt, an der das Original steht.
- Zahlen, Daten, Namen und wörtliche Zitate werden unverändert aus der Stelle übernommen.
- Belegte Aussage ist der Text eines Absatzes, einer Tabellenzelle oder Überschrift seit der vorigen Fußnote bis zur Fußnote. Folgen mehrere Fußnoten direkt aufeinander, belegen sie die Aussage gemeinsam.
- `./brain pruefen` prüft je Beleg: Label = `sources[].id` (Regel `fussnoten`), Stelle steht im Auszug der Fassung (`stellen`; `x-brain-stelle` darf den Titel der Marke enthalten, eine Stelle umfasst ihre Unterabschnitte), Zahlen, Daten und Zitate (in „…“, "…", »…«) der Aussage stehen wörtlich in der Stelle (`woertlich`). Ob die Stelle die Aussage inhaltlich trägt, prüft der Agent beim Ingest.
- Lässt sich eine Aussage nach zwei Korrekturversuchen nicht belegen, bekommt sie eine Marke `[!unbelegt]` (siehe „Marken und Prüfkorb“).

### Belegabdeckung

Jede **Belegeinheit** einer Fach- und Quellenseite trägt mindestens eine Fußnote (ein Beleg im Sinn dieses Abschnitts; ob er die Aussage trägt, bleibt Sache der Belegprüfung). Belegeinheit ist ein Absatz, ein Listenelement (ein Element mit Unterliste zählt mit seinem eigenen Text) oder eine Tabellenzeile (ohne Kopfzeile; die Fußnote darf in jeder Zelle stehen). Eine Marke `[!unbelegt]` oder `[!widerspruch]` direkt nach einer Aussage ersetzt die Fußnote: Die Aussage ist dann als offen gekennzeichnet und im Prüfkorb.

Keine Belegeinheit sind:

- Überschriften, Hinweiskästen (Callouts, auch Marken) und Fußnotendefinitionen,
- reine Linklisten (Listenelemente und Absätze, die nur aus Links bestehen, z. B. `## Siehe auch`, `## Quellen`, `## Verwendet in`) und Absätze, die mit `:` enden (Überleitung zu einer Liste),
- die Einleitung: Text vor der ersten Überschrift ab Tiefe 2,
- der **Überblick**: alles unter einer Überschrift `Überblick` (beliebiger Tiefe) bis zur nächsten Überschrift gleicher oder höherer Ebene. So wird ein Abschnitt ausdrücklich gekennzeichnet, der nur einordnet und keine Aussage aus einer Quelle macht; Zahlen, Namen und Zuständigkeiten gehören nicht hinein,
- der Abschnitt `## Einschätzung` (Bewertungen des Agenten ohne Belege, siehe „Fachseite“) und der Abschnitt `## Fassungen` einer Quellenseite (Angaben aus dem Quellenregister).

Antwortseiten, Ziel-Seite, Prüfkorb und Retro-Seiten sind nicht betroffen (Antworten belegen über die Seiten, auf die sie sich stützen, die übrigen sind abgeleitet oder Rückschau).

`./brain pruefen` meldet jede Belegeinheit ohne Fußnote als Befund `beleg-fehlt` mit Seite und Zeile; `./brain kennzahlen` zeigt die Belegabdeckung (`belegabdeckung`: Einheiten, belegt, Anteil, je Seite). Behebung je Fundstelle: den Beleg ergänzen (Belegprüfung wie im Ingest), die Aussage streichen oder, wenn sie sich nicht belegen lässt, als `[!unbelegt]` markieren. Ist ein Abschnitt kein Beleg-Kandidat (nur Einordnung), kennzeichnet ihn die Überschrift `Überblick`. (Eingeführt in zwei Stufen: erst als Hinweis, nach einmaliger Bereinigung der bestehenden Seiten als Befund.)

`./brain pruefen` und `./brain hinweise` lassen sich mit `--geaendert` auf die Seiten beschränken, die sich seit dem letzten Commit geändert haben oder neu sind (nur im Git-Repository; nicht zusammen mit Seitenangaben). Abgeleitete Seiten wie Indizes prüft der Lauf vollständig ohne `--geaendert`.

### Bilder und Transkription

**Word (`.docx`):** Sind Überschriften des Dokuments selbst nummeriert („2 Ausgangslage“, „5.2. Betrieb“) und die Nummern eindeutig, trägt die Stellenmarke die Nummer aus dem Text statt der Zählung des Adapters: `[Stelle: Abschnitt 5.2 – Betrieb]` → `x-brain-stelle: Abschnitt 5.2`; der Titel der Marke ist der Text ohne die Nummer. So steht der Beleg im Original unter derselben Nummer. Unnummerierte Überschriften eines teilnummerierten Dokuments tragen die Nummer des nächsthöheren nummerierten Abschnitts plus Zählung der unnummerierten Unterabschnitte darunter ab 1: `[Stelle: Abschnitt 3 / 2 – Wartung]` (zweiter unnummerierter Unterabschnitt unter Abschnitt 3); tiefer verschachtelte zählen mit Punkt weiter (`Abschnitt 3 / 2.1`). Unnummerierte Überschriften vor der ersten Nummer gehören zum Vorspann `0` (`Abschnitt 0 / 1 – Einleitung`). Eine Stelle umfasst die Unterstellen mit dem Nummernpräfix (`Abschnitt 2` umfasst `Abschnitt 2.1` und `Abschnitt 2 / 1`; `Abschnitt 3 / 2` umfasst `Abschnitt 3 / 2.1`). Ist keine Überschrift nummeriert oder kommt eine Nummer doppelt vor, zählt der Adapter wie bei Markdown (1, 1.1, 2 …). Belege auf ältere Fassungen behalten ihre Stelle; ändert sich die Stellenform einer Quelle bei einer neuen Fassung, meldet `./brain vergleich` das als `verschoben`/`geändert`.

**E-Book (`.epub`):** Stellen sind Kapitel nach dem Inhaltsverzeichnis des E-Books (EPUB3-`nav` oder EPUB2-NCX), Art `Kapitel`, so tief verschachtelt wie das Inhaltsverzeichnis. Die Stellenform folgt der Regel für Word: Tragen die Kapiteltitel des Inhaltsverzeichnisses eigene, eindeutige Nummern („2 Ausgangslage“, „5.2. Betrieb“), steht deren Nummer in der Marke (`[Stelle: Kapitel 5.2 – Betrieb]` → `x-brain-stelle: Kapitel 5.2`); sonst zählt der Adapter nach Position (`Kapitel 1`, `Kapitel 1.1`, `Kapitel 2` …). Eine Stelle umfasst ihre Unterkapitel mit dem Nummernpräfix (`Kapitel 1` umfasst `Kapitel 1.2`); `./brain auszug <fassung> --stelle <stelle> --ohne-unterstellen` liefert nur den eigenen Text bis zur nächsten Stellenmarke (gilt für jedes Format mit Hierarchie, z. B. Word, Markdown); unnummerierte Titel eines teilnummerierten Buchs zählen wie bei Word (`Kapitel 3 / 2`). Text vor dem ersten Eintrag des Inhaltsverzeichnisses (Titelblatt, Vorwort) ist `Kapitel 0`. Fehlt ein brauchbares Inhaltsverzeichnis, ist jedes Dokument in Lesereihenfolge ein Kapitel (`Kapitel 1`, `Kapitel 2` …, Titel aus der ersten Überschrift). Ein kaputtes oder DRM-geschütztes EPUB meldet `./brain auszug` mit Exit-Code 3 (die Engine entfernt kein DRM). Unter der ersten Kopfzeile des Auszugs stehen, soweit das E-Book sie nennt, die Kopfzeilen `<!-- Titel: … -->`, `<!-- Autor: … -->` (mehrere Autoren mit Komma) und `<!-- Sprache: … -->` aus den Metadaten; daraus belegen Quellen- und Personenseiten Titel, Autor und Sprache. Weicht die Metadatensprache offensichtlich vom Text ab (Stoppwort-Zählung für Deutsch und Englisch, erst ab genug Text und klarem Abstand), steht die Textsprache (`de`, `en`) in der Kopfzeile.

**Kindle-Formate (`.mobi`, `.azw3`):** Die Fassung bleibt die unveränderte Originaldatei. Der Adapter wandelt sie in einem temporären Ordner mit einem Hilfswerkzeug im Werkzeug-Image (Python-Paket `mobi`, ADR 0012) in ein EPUB und erzeugt daraus Auszug und Kopfzeilen mit dem EPUB-Adapter: gleiche Stellenform (`Kapitel 1`, `Kapitel 1.1 – Titel`), gleiche Kopfzeilen für Titel, Autor und Sprache. Die Umwandlung ist Zwischenstand und liegt nie neben der Fassung; zwischengespeichert wird nur der Auszug (`.brain/`, nicht versioniert), je Fassung und Adapter-Version (die Version des Kindle-Adapters enthält die des EPUB-Adapters). Ein altes MOBI (MOBI 6) kennt nur ein flaches Inhaltsverzeichnis, dann sind alle Kapitel Stellen der obersten Ebene; AZW3 behält die Gliederung. Eine DRM-geschützte oder beschädigte Datei meldet `./brain auszug` mit Exit-Code 3 und legt nichts an (die Engine entfernt kein DRM); andere Kindle-Endungen (`.azw`, `.kfx`) sind nicht lesbar.

**Excel (`.xlsx`):** Die Stelle ist der Blattname, nicht die Blattnummer: `[Stelle: Blatt Kataster]` → `x-brain-stelle: Blatt Kataster`. Ein großes Blatt (mehr belegte Zeilen als die Grenze) teilt der Adapter in Zeilenbereiche: `[Stelle: Blatt Kataster, Zeilen 12–18]` → `x-brain-stelle: Blatt Kataster, Zeilen 12–18`. Die Zahlen sind Zeilennummern des Blatts (leere Zeilen zählen in der Nummer, nicht gegen die Grenze); die Kopfzeile steht in jedem Bereich. Ein Blatt mit höchstens Grenze-vielen belegten Zeilen bleibt eine Stelle. Die Grenze steht auf der Ziel-Seite: Feld `x-brain-excel-zeilen`, eine ganze Zahl ab 2 (optional, Standard 50; ein ungültiger Wert ist ein Befund von `./brain pruefen`, `excel-zeilen`, bis zur Korrektur gilt der Standard). Ändert sie sich, werden die Auszüge neu erzeugt; bestehende Belege auf Zeilenbereiche gelten nur, solange die Bereiche gleich bleiben (`./brain pruefen` meldet sonst `stellen`). Beleg auf `Blatt <Name>` bei einem großen Blatt umfasst alle Zeilenbereiche, `woertlich` sucht dann im ganzen Blatt, bei einem Zeilenbereich nur in diesem. Eingefügte oder umsortierte Blätter in einer neuen Fassung ändern keine Stelle, `./brain vergleich` meldet Änderungen je Blatt oder Zeilenbereich. Die alte Stellenform (`Blatt 2`, `Blatt 2 – Name`, Nummer statt Name) bleibt für Belege auf ältere Fassungen gültig: die Nummer meint das n-te Blatt der Fassung. Neue Belege nennen immer den Blattnamen.

Fotos (`.jpg`, `.jpeg`, `.png`; `.heic` erst als `.jpg` exportieren) haben keinen Text, den ein Skript lesen kann. Den Text liefert der Agent als **Transkription**:

```text
raw/fassungen/<quelle>/<prüfsumme12>.png                 Fassung (Bild, LFS)
raw/fassungen/<quelle>/<prüfsumme12>.transkription.md    Transkription (Markdown, versioniert)
```

- Ein Bild ist genau eine Stelle: `[Stelle: Bild 1]` → `x-brain-stelle: Bild 1`.
- Die Transkription gehört zur Fassung (gleiche Prüfsumme) und wird mit `./brain transkription <fassung> <datei>` abgelegt, nie von Hand unter `raw/` geschrieben. Der Auszug enthält sie dann unter der Stelle; `pruefen` prüft Belege auf das Bild gegen sie wie gegen jeden anderen Auszug.
- Inhalt: nur, was auf dem Bild steht, wörtlich (auch Schreibfehler und Abkürzungen), gegliedert mit Markdown (Überschrift je Plakat oder Cluster, Listen für Karten, `→` für Pfeile). Unleserliches als `[unleserlich]`, Beschreibungen des Agenten (Anordnung, Farben, Skizzen) in eckigen Klammern `[…]`. Keine Stellenmarken.
- Ändert sich die Transkription, ist das kein neuer Stand der Quelle: die Fassung bleibt dieselbe.

**Folien (`.pptx`) und PDF-Seiten:** Ihr Text kommt weiter aus der Fassung. Hat eine Folie oder Seite keinen eigenen Text (nur ein Bild, ein Diagramm, ein Scan), legt der Agent eine Transkription **je Folie oder Seite** ab, mit demselben Befehl und am selben Ort neben der Fassung (`<prüfsumme12>.transkription.md`). Die Datei trägt je Folie oder Seite eine eigene Zeile `[Stelle: Folie 3]` bzw. `[Stelle: Seite 3]` (ohne Titel) und darunter den abgeschriebenen Text; Folien und Seiten ohne Eintrag bleiben, wie sie sind. Text vor der ersten Marke, Marken einer anderen Art, doppelte Marken oder Nummern, die es in der Fassung nicht gibt, lehnt `./brain transkription` ab (nichts wird abgelegt). Der Auszug hängt den Text unter die Stelle, nach den Notizen, hinter einer Zeile `Transkription:`; Belege nennen die Stelle der Folie oder Seite (`x-brain-stelle: Folie 3`), und `pruefen` (`stellen`, `woertlich`) prüft sie gegen den Text der Fassung samt Transkription. Die Transkription ist ungeprüftes Agentenwerk: Fehler korrigiert man, indem man die Datei neu mit `./brain transkription` ablegt (sie ersetzt die vorige vollständig). Für Fotos gilt weiter die Regel „keine Stellenmarken“ oben.

`./brain hinweise` meldet **bildlastige** Folien und Seiten als Hinweis `bildlastig` (kein Befund, Exit-Code 0): in der jüngsten Fassung einer Quelle jede Folie oder Seite, die ein Bild enthält, weniger als 80 Zeichen eigenen Text hat und nicht transkribiert ist. Bei Folien zählt der Text ohne Titel, Fußzeile, Foliennummer und Datum; bei PDF zählt der ganze Text der Seite, eine Fußzeile bleibt aber meist unter der Grenze. Der Hinweis nennt die Stellen (`Folie 2, Folie 5`). Behebung: Bild ansehen, abschreiben, ablegen; ist das Bild ohne Inhalt (Logo, Dekoration), im Log vermerken (der Hinweis bleibt dann bestehen).

### Externe Quellen

Quellen außerhalb des Repos (z. B. ein synchronisierter Ordner, an dem andere weiterarbeiten) werden nicht kopiert, sondern lokal eingetragen. Eine Zeile je Datei oder Ordner in `.local/externe-quellen.txt`:

```text
# <name> <absoluter Pfad>   (Name: a-z, 0-9, „-“; Pfad darf Leerzeichen, #, Klammern enthalten, kein „:“)
team-ablage /pfad/zu/Geteilter Ordner (Kopie) #1
```

- Die Datei liegt in `.local/` (gitignored): Echte Pfade und Dateinamen kommen so nie in einen Commit. Eintragen und ändern nur die Kuratierenden oder der Agent auf ihre Anweisung, von Hand.
- `./brain fassungen --extern` hängt jeden eingetragenen Pfad im Container **nur lesbar** (`:ro`) unter demselben Pfad ein, liest alle Dateien (Unterordner eingeschlossen, ohne versteckte Dateien und Office-Sperrdateien `~$…`) und legt jeden neuen Stand als Fassung unter `raw/fassungen/<quelle>/` ab, wie bei Quellen in `raw/`. Ohne `--extern` werden externe Pfade weder eingehängt noch gelesen. Fehlt ein eingetragener Pfad, bricht der Befehl ab. Eine Datei, die sich nicht lesen lässt (z. B. ein nur in der Cloud liegender Platzhalter), meldet er als `unlesbar` mit `fehler` und legt nichts an.
- Im Quellenregister steht statt des Pfads `extern:<name>` (eingetragene Datei) oder `extern:<name>/<hash12>` (Datei in einem eingetragenen Ordner; Hash des relativen Pfads). Die Kennung der Quelle ist `<name>`, `<name>-2`, … in der Reihenfolge der ersten Erkennung. Den echten Pfad nennt nur die Ausgabe von `fassungen` im Feld `original`.
- Eine umbenannte oder verschobene Datei gilt als neue Quelle; hat sie denselben Inhalt wie eine schon erfasste Fassung (auch einen älteren Stand), meldet `fassungen` sie als `doppelt`.
- **Status je Datei:** `neu` (erste Fassung einer Quelle), `geändert` (neue Fassung, mit `vorige`), `unverändert`, `doppelt`, `unlesbar` (mit `fehler`), `zugeordnet` und `kopie-abweichend` (siehe unten). Jede Meldung nennt `quelle` und `pfad`; `original` (der echte Pfad) steht nur bei externen Quellen.
- **Herkunft:** Jede Quelle soll auf ihr Original zeigen (`extern:…`), damit spätere Änderungen am Original als `geändert` erkannt werden. Eine Quelle, die nur als lose Datei in `raw/` erfasst wurde (`pfad: raw/<name>.<endung>`; die Datei selbst entfällt nach dem Erfassen), meldet `./brain hinweise` als `herkunft-unbekannt`. Behebung: Ist der Ordner des Originals schon eingetragen, darf der Agent (auch der Lint) selbst `./brain fassungen --extern --nur-zuordnen` ausführen und das Ergebnis committen; Pfade suchen oder neu eintragen darf er nicht, das bleibt bei den Kuratierenden.
- **Zuordnung:** Findet `./brain fassungen --extern` eine externe Datei, deren Prüfsumme der neuesten Fassung einer solchen Quelle gleicht, meldet es `zugeordnet` (mit `vorher`, dem bisherigen Ort). Die Quelle zeigt dann auf die externe Datei; Kennung, Fassungen, Auszüge und Belege bleiben, denn Belege zeigen auf Fassungen, nicht auf das Original. Die lose Kopie `raw/<name>.<endung>` entfällt (`entfernt`, falls sie noch vorliegt), weil ihr Inhalt als Fassung unter `raw/fassungen/` erhalten ist und sie beim nächsten Lauf sonst als `doppelt` erschiene. Gleicht die Datei nur einem älteren Stand, ist sie `doppelt`; zugeordnet wird nur der neueste.
- **Abweichende Kopie:** Liegt in `raw/` noch die lose Kopie, aber mit einem Stand, der keiner Fassung entspricht (von Hand geändert), ordnet `fassungen` nicht zu und meldet `kopie-abweichend` (mit `vorher` und `meldung`). Die Kopie bleibt liegen und wird in diesem Lauf nicht erfasst, damit sie weder zu einer zweiten Quelle wird noch ihren Stand verliert. Das Original gilt: Ist die Kopie überholt, entfernen sie die Kuratierenden (oder der Agent auf ihre Anweisung); der nächste Lauf ordnet dann zu.
- **Gleiches Original in mehreren Ordnern:** Zugeordnet wird das erste, die übrigen sind `doppelt`. „Erstes“ heißt: in der Reihenfolge der Zeilen in `.local/externe-quellen.txt`, innerhalb eines Ordners nach relativem Pfad sortiert. Wer die Herkunft festlegen will, stellt den maßgeblichen Ordner nach oben.
- **Ablage-Modus (Spec #195):** Wie eine neue Fassung abgelegt wird, ist wählbar: `referenz` (Default bei externen Quellen: keine Bytes in `raw/`, das Register hält nur Prüfsumme und den stabilen Datei-Identifikator; die Bytes bleiben am externen Original und werden über den Lese-Seam on-demand aufgelöst), `kopie` (Default für lose Dateien in `raw/`: Bytes nach `raw/fassungen/<quelle>/<prüfsumme12><endung>` wie bisher) oder `inhalt` (nur Prüfsumme und der extrahierte Inhalt als Markdown in `raw/`). Pro Eintrag steht der Modus als `ablage:<modus>` in `.local/externe-quellen.txt` (z. B. `<name> ablage:kopie <absoluter Pfad>`), pro Lauf überschreibt `--ablage <modus>` ihn (`--ablage referenz` nur mit `--extern`, sonst lägen bei Quellen aus `raw/` keine Bytes mehr vor). Belege und Fassungs-IDs bleiben beim Moduswechsel gültig, denn sie zeigen auf die Fassung (`datei`), nicht auf die Bytes.
- **Auswahl:** `./brain fassungen --extern <auswahl>…` prüft nur die gewählten externen Dateien: `<name>` (ganzer Eintrag), `<name>/<relativer Pfad>` (eine Datei im eingetragenen Ordner), `<name>/<unterordner>`, `quelle:<id>` (das Original einer schon erfassten Quelle, z. B. um sie auf Änderungen zu prüfen, ohne ihren Pfad zu kennen) oder `extern:<name>[/<hash12>]` (Ort im Quellenregister). Mit Auswahl liest der Befehl `raw/` nicht, er legt also nur zu den gewählten Dateien etwas an. Trifft eine Auswahl keine Datei, bricht der Befehl ab, ohne etwas anzulegen; ebenso bei `quelle:<id>` einer Quelle ohne bekannte Herkunft. Ohne Auswahl gilt `--extern` für alle Dateien aller Einträge. Der Agent bringt echte Quellen nur auf diesem Weg ins Repo; Dateien, die die Kuratierenden selbst nach `raw/` legen, gelten als lose Dateien (unten).
- **Sprechende Kennung:** `./brain fassungen --extern <auswahl> --kennung <kennung>` benennt die eine gewählte Datei, wenn sie eine neue Quelle wird (statt `<name>`, `<name>-2`, …); die Kennung wird auf Kleinbuchstaben, Ziffern und `-` normalisiert und bei Bedarf mit Zähler eindeutig gemacht. Sie ist optional; ohne Angabe bleibt alles wie oben. Die Auswahl muss genau eine Datei treffen, sonst Abbruch ohne Änderung; eine schon bekannte Quelle behält ihre Kennung. Die Kennung beschreibt das Thema (`workshop-termine`), nie Pfad oder Dateiname. `./brain pruefen` meldet (Regel `kennung-pfad`) Kennungen im Quellenregister, die wie eine Dateiendung enden (`…-docx`) oder wie ein Pfad beginnen (`users-…`, `home-…`); Behebung: neutral benennen und die Quelle neu erfassen.
- **Rechnerwechsel:** Das Register steht im Repo, `.local/externe-quellen.txt` nicht. `./brain hinweise` meldet je Quelle, deren `extern:<name>` auf diesem Rechner nicht eingetragen ist, `herkunft-nicht-aufloesbar` (kein Befund, Exit-Code 0); bis dahin erkennt `./brain fassungen --extern --bekannte` Änderungen dieser Quelle nicht. Behebung: den Namen identisch in `.local/externe-quellen.txt` eintragen (mit dem Pfad dieses Rechners), dann `./brain fassungen --extern --nur-zuordnen`. Das Eintragen bleibt bei den Kuratierenden.
- `--extern --nur-zuordnen` ordnet nur zu (und meldet `unlesbar`): Es erfasst keine neuen externen Dateien und liest `raw/` nicht. So lassen sich Quellordner eintragen, ohne dass jede Datei darin als Fassung ins Repo kommt.
- `--extern --bekannte` prüft nur Quellen mit bekannter Herkunft (`extern:`-Kennung) auf Änderungen: je Quelle `unverändert`, `geändert` (neue Fassung, ältere bleiben; weiter mit „Neue Fassung“) oder `unlesbar`. Neue, unbekannte Dateien legt es nicht an und `raw/` liest es nicht. Nicht kombinierbar mit `--offen`, `--nur-zuordnen` oder einer Auswahl (Abbruch).
- **Website-Snapshots:** Liegt eine Website als lokale Datei vor (z. B. als Markdown-Snapshot, den die Kuratierenden abgelegt haben), gilt sie als Quelle wie jede andere – aber nur mit dem eigentlichen Inhalt: Navigation, Menü, Footer, Werbung und sonstiger Boilerplate gehören nicht ins Wiki; nur der Artikel- bzw. Seiten-Content wird erfasst (#156).
- `--extern --offen [<auswahl>…]` listet nur die externen Dateien, deren Ort noch keine Quelle im Register hat (JSON, je Datei `ort` (als Auswahl verwendbar), `pfad`, `original`, bei nicht lesbaren Dateien `fehler`). Es liest keine Inhalte und legt nichts an.
- **Format-Pakete:** Liegt dasselbe Werk in mehreren Formaten vor, fasst man sie lokal zu einem Format-Paket (Glossar) zusammen: Der Haupteintrag steht wie gewohnt als `<name> <absoluter Pfad>` (eine Datei), jede weitere Datei als Variante in `.local/externe-quellen.txt` weiter unten: `<name> variante-von:<haupt-name> <absoluter Pfad>`. Haupteintrag und Varianten müssen Dateien sein (kein Ordner), der Haupteintrag steht vor seinen Varianten und ist selbst keine Variante; sonst bricht der Befehl ab. Nur die **beste Datei** des Format-Pakets ist Quelle (Register: `extern:<name>` ihres eigenen Eintrags); die übrigen sind Varianten und erscheinen weder als Quelle noch in `fassungen --extern --offen` noch in der Ausgabe von `fassungen --extern`. Eine schon als Quelle erfasste Datei bleibt auch als Variante (oder abgelöste Hauptdatei) für `--extern --bekannte` und die Auswahl erreichbar, damit Änderungen am Original auffallen; nur `--offen` und die Neuerfassung überspringen Varianten. Rangfolge nach Endung (fest, `llm-wiki/src/quellen/pakete.ts`): `.epub`, `.azw3`, `.mobi`, `.pdf`, `.docx`; unbekannte Endungen haben den niedrigsten Rang, bei gleichem Rang gewinnt der frühere Eintrag. Pfade und Dateinamen der Format-Pakete stehen nie im Register oder Repo. `./brain hinweise` meldet (kein Befund, Exit-Code 0) `variante-ohne-hauptdatei` (die Hauptdatei einer Variante ist nicht ingestiert) und `paket-beste-nicht-ingestiert` (die beste Datei ist eine Variante und noch keine Quelle); sie nennen nur Eintragsnamen. Behebung: die beste Datei ingestieren (`./brain fassungen --extern --offen`); Eintragen und Ändern der Format-Pakete bleibt bei den Kuratierenden.
- **Lose Dateien in `raw/`:** Eine Datei, die jemand von Hand nach `raw/` legt (außerhalb von `raw/fassungen/`), gilt als bewusst abgelegt; das Quellen- und das Markenregister gehören nicht dazu. `./brain fassungen --offen` (ohne `--extern`) listet die noch nicht erfassten (JSON, je Datei `pfad`; legt nichts an). `./brain fassungen` (ohne `--extern`) erfasst sie wie eine externe Datei: Quelle mit `pfad: raw/<name>.<endung>`, Fassung unter `raw/fassungen/<quelle>/`, Status `neu`; danach entfällt die lose Datei, denn ihr Inhalt liegt als Fassung vor. Die Quelle bleibt im Register unter ihrem `raw/`-Pfad (das Format ändert sich nicht); jeder weitere Lauf meldet sie `unverändert`, solange keine Datei gleichen Namens mit neuem Inhalt auftaucht (dann `geändert`). Ihre Herkunft ist unbekannt (Hinweis `herkunft-unbekannt`, Behebung durch Zuordnung wie oben); der Weg über das Register externer Quellen bleibt der empfohlene, weil nur er die Herkunft behält. `--extern --offen` nennt weiterhin nur externe Dateien.

### Neue Fassung

Meldet `./brain fassungen` eine Quelle als `geändert`, vergleicht `./brain vergleich <quelle>` die Auszüge der beiden neuesten Fassungen (oder `./brain vergleich <alte-fassung> <neue-fassung>`). Die JSON-Ausgabe enthält:

- `stellen`: nur die Unterschiede, je Stelle `status` `geändert` | `umsortiert` (dieselben Zeilen in anderer Reihenfolge, z. B. neu sortierte Tabelle) | `verschoben` (andere Nummer oder anderer Titel, gleicher Text) | `hinzugefügt` | `entfernt`, `vorher` (alte Marke, falls anders), und die Zeilen `entfernt` / `hinzugefuegt`. `unveraendert` zählt die gleich gebliebenen Stellen. Zugeordnet wird nach gleicher Marke, dann gleichem Titel, dann gleichem Text (umbenannt und umnummeriert), dann gleicher Nummer mit gemeinsamer Zeile.
- `seiten`: jede Seite mit Belegen auf eine ältere Fassung der Quelle, je Beleg `status` `unverändert` | `verschoben` (mit `neueStelle`) | `geändert` | `entfernt` (eine Stelle umfasst ihre Unterabschnitte; Überschrift und Zeilenreihenfolge zählen nicht zum Inhalt). `betroffen: true`, sobald ein Beleg `geändert` oder `entfernt` ist; `unverändert` und `verschoben` belegen auf der alten Fassung weiter dasselbe.

Regeln für den Ingest einer neuen Fassung:

- **Nur betroffene Seiten** und die Quellenseite werden bearbeitet. Seiten mit `betroffen: false` bleiben unverändert und belegen weiter die ältere Fassung (Fassungen sind unveränderlich, der Beleg bleibt gültig).
- Auf einer bearbeiteten Seite wechseln alle Belege dieser Quelle auf die neue Fassung, wo die Stelle die Aussage noch trägt: `unverändert` → nur `resource` tauschen; `verschoben` → `resource` und `x-brain-stelle` (= `neueStelle`) tauschen; `geändert` → Aussage gegen die neue Stelle prüfen (Belegprüfung) und anpassen; `entfernt` → andere Stelle suchen, sonst Aussage weglassen oder als `[!unbelegt]` markieren. Widerspricht die neue Fassung der alten, gilt die neuere; einen Widerspruch zu anderen Quellen markieren wie sonst auch.
- Neues Wissen aus `hinzugefügt`-Stellen kommt wie bei einer neuen Quelle hinzu.
- Jede bearbeitete Seite bekommt ein neues `generated.at` (und `x-brain-skill`) und verliert ihre `verified`-Einträge (siehe Seitenformat).

### Nach-Ingest

Nach einer Zieländerung (Ziel-Stand gestiegen) wird eine schon ingestierte, **unveränderte** Fassung erneut gegen das aktuelle Ziel gelesen. Der Auszug liegt vor; es entsteht keine neue Fassung. Regeln:

- **Was sich am Ziel geändert hat** (für Nach-Ingest und Lint): Ausgangspunkt ist der älteste Commit, der auf der Ziel-Seite die Zeile `x-brain-ziel-stand: <vermerk>` eingeführt hat, gefunden über den Stand-Wert im Diff, nicht über Commit-Nachrichten. Dann alle Änderungen seither ansehen:

  ```bash
  c=$(git log --format=%H -G '^x-brain-ziel-stand: *<vermerk> *$' -- content/ziel.md | tail -n 1)
  git diff "$c" HEAD -- content/ziel.md
  ```

  Fehlt der Vermerk (oder findet sich kein Commit), die ganze Ziel-Seite als neu betrachten.

- **Nur ergänzen:** Aussagen, die erst unter dem neuen Ziel wichtig sind, kommen hinzu (auf bestehenden oder neuen Fachseiten), mit Belegen auf dieselbe Fassung. Bestehende Aussagen und Belege bleiben, wie sie sind; keine zweite Aussage zu etwas, das schon dasteht (vorher die Seite und den Bereichsindex lesen).
- Was unter dem neuen Ziel unwichtig geworden ist, wird **nie** gelöscht oder umgeschrieben; der Lint nennt es den Kuratierenden als Vorschlag.
- Jede ergänzte Seite bekommt ein neues `generated.at` (und `x-brain-skill`) und verliert ihre `verified`-Einträge; nicht ergänzte Seiten bleiben unberührt.
- Die Quellenseite bekommt `x-brain-ziel-stand` = Stand der Ziel-Seite, auch wenn nichts zu ergänzen war (dann ändert sich nur der Vermerk, `generated` bleibt).

## Marken und Prüfkorb

Eine **Widerspruchsmarke** (kurz Marke) zeigt den Kuratierenden eine Aussage, die sie entscheiden müssen. Sie ist ein Callout und steht direkt nach der betroffenen Aussage (im selben Abschnitt, in Listen eingerückt im selben Listenpunkt). Es gibt zwei Arten:

```markdown
Das Altsystem bindet mehrere Nachbarsysteme an.[^workshop-a-3]

> [!widerspruch] W-1 Widerspruch: Anzahl der Nachbarsysteme
> Workshop A nennt drei Nachbarsysteme,[^workshop-a-3] Dokument B nennt vier.[^dokument-b-2-1]

- Ablösung
  > [!unbelegt] U-1 Nicht belegt: Ablösetermin
  > Das Altsystem wird abgelöst, angeblich bis Ende des Jahres. Grund: Workshop A, Abschnitt 4 nennt die Ablösung nur als geplant, ohne Termin.
```

| Art | Wann | Inhalt |
|---|---|---|
| `[!widerspruch]` | Quellen (oder Stellen derselben Quelle) sagen Unvereinbares | beide Seiten des Widerspruchs, jede mit ihrem Beleg |
| `[!unbelegt]` | eine wichtige Aussage hat nach zwei Korrekturschleifen keinen tragenden Beleg | die Aussage ohne Fußnote, danach `Grund:` mit der geprüften Stelle und warum sie nicht trägt |

- **Kennung:** Jede Marke trägt hinter dem Callout-Typ eine feste Kennung: `W-<nr>` bei `[!widerspruch]`, `U-<nr>` bei `[!unbelegt]`. Die nächste freie Nummer liefert `./brain marken-kennung <widerspruch|unbelegt>`; sie wird im Markenregister `raw/markenregister.json` festgehalten und nie doppelt vergeben oder nach dem Auflösen einer Marke wiederverwendet. Gehört eine Marke auf mehrere Seiten (etwa beide Seiten eines Widerspruchs), tragen alle dieselbe Kennung und denselben Kurztitel.
- Erste Zeile: `> [!widerspruch] W-<nr>` bzw. `> [!unbelegt] U-<nr>`, dann ein Kurztitel, der mit `Widerspruch:` bzw. `Nicht belegt:` beginnt (Quartz zeigt nur den Titel, nicht die Art). Kurztitel ohne Zahlen, Daten und Zitate (die Kennung zählt nicht dazu), sonst prüft `woertlich` sie gegen den ersten Beleg.
- Weitere Zeilen mit `> `: ein bis drei Sätze. Belege darin sind gewöhnliche Fußnoten mit `sources`-Eintrag und werden wie jede Aussage geprüft. Was nicht belegt ist, bekommt keine Fußnote.
- Die Aussage selbst bleibt im Text nur so weit stehen, wie sie belegt ist; Strittiges oder Unbelegtes steht allein in der Marke.
- `./brain aufbereiten` sammelt alle Marken in `content/pruefkorb.md` (`type: pruefkorb`): je Art eine Liste, **ein Eintrag je Kennung** – Kennung und Kurztitel, darunter je betroffene Seite eine Zeile mit dem Text der Marke – aufsteigend nach Kennung-Nummer. Marken ohne Kennung (ältere Form) bleiben je eigener Eintrag in der bisherigen Zeilenform. Ohne Marken steht dort „Keine offenen Marken.“
- `./brain pruefen` meldet einen veralteten Prüfkorb (Regel `pruefkorb-aktuell`) sowie Kennungsfehler (Regel `marken-kennung`): eine Marke ohne Kennung, eine Kennung mit falschem Buchstaben für ihre Art (`W-…` bei unbelegt) und dieselbe Kennung mit abweichendem Kurztitel auf verschiedenen Seiten. Behebung: `./brain marken-kennung <art>` aufrufen, die Kennung in den Markenkopf schreiben (oder die Titel angleichen).

### Marke auflösen

Die Kuratierenden entscheiden; ein Agent löst eine Marke nur auf ihre Anweisung auf.

1. Die Aussage auf der Seite so fassen, wie entschieden (mit Beleg auf die maßgebliche Stelle) oder streichen, und die Marke entfernen. Bleibt eine Seite des Widerspruchs als Hinweis wichtig, als gewöhnliche belegte Aussage stehen lassen (z. B. „Dokument B nennt dagegen vier.“).
2. `./brain aufbereiten`, dann `./brain pruefen` bis `[]`.
3. Committen mit der Nachricht `Prüfkorb: <Kurztitel> aufgelöst` und im Rumpf der **Begründung** der Entscheidung (wer, warum, welche Stelle gilt). Die Begründung steht nur im Commit, nicht im Wiki; `git log -- content/<seite>.md` findet sie wieder.

## Verweise

Verweise zwischen Seiten sind Standard-Markdown-Links mit Pfad ab `content/`, beginnend mit `/` und mit Endung `.md`: `[Workshop Zielbild](/quellen/workshop-zielbild.md)`. Keine `[[Wikilinks]]`. Das Ziel muss existieren (`./brain pruefen` meldet sonst einen Befund).

Jede Fach- und Quellenseite soll von mindestens einer anderen Inhaltsseite aus verlinkt sein, nicht nur über ihren Index. `./brain hinweise` meldet sonst den Hinweis `verwaist`. Verweise aus `index.md`, `log.md`, Prüfkorb und Retro-Seiten zählen dabei nicht; Ziel-Seite, Prüfkorb, Retro- und Antwortseiten sind nie verwaist. Hinweise sind keine Fehler (Exit-Code 0); sie bearbeitet der Skill `brain-lint`.

## Indizes

`./brain aufbereiten` erzeugt `index.md` je Ordner aus `title` und `description` der Seiten (ADR 0004). Ein Index hat höchstens so viele Einträge, wie die **Grenze** erlaubt: Feld `x-brain-index-grenze` auf der Ziel-Seite, eine ganze Zahl ab 2, Standard 100. Fehlt das Feld, gilt der Standard; ein ungültiger Wert ist ein Befund von `./brain pruefen` (`index-grenze`), bis zur Korrektur gilt der Standard.

Hat ein Ordner mehr Einträge (Unterordner und Seiten) als die Grenze, teilt `aufbereiten` seine Seiten in **Unter-Indizes** `<ordner>/index-<von>-<bis>/index.md` (bei gleichem Anfang nur `index-<von>`; `0` steht für Ziffern und Sonderzeichen). Die Einträge bleiben alphabetisch und sind nach Anfangsbuchstaben in Teile mit höchstens Grenze-vielen Einträgen geteilt; bei vielen Titeln mit gleichem Anfang nach längeren Anfängen, zuletzt nach Anzahl. Der Bereichs-Index (`<ordner>/index.md`) behält seine Unterordner und verweist auf die Unter-Indizes; der Root-Index verweist wie bisher auf den Bereichs-Index. Wächst oder schrumpft der Bereich, werden Unter-Indizes neu erzeugt, und nicht mehr gebrauchte entfernt `aufbereiten`; `pruefen` meldet veraltete (`index-aktuell`). Unter-Indizes tragen `x-brain-index-teil: true`, sind keine Inhaltsseiten (nie verwaist, nicht im Prüfkorb, nicht in den Kennzahlen) und werden nie von Hand geschrieben.

Titel ohne lateinischen Buchstaben (rein numerisch oder nicht-lateinisch) bilden einen Teil, der „0-9“ (beginnt mit Ziffer) oder „Sonstige“ heißt und im Ordnernamen `0` trägt; sortiert wird nach dem Schlüssel, der Titel ordnet nur innerhalb gleicher Schlüssel. Ein Ordner, der allein durch Unterordner über der Grenze liegt, bleibt ungeteilt (Unterordner werden nie aufgeteilt) und löst `navigation.sucheNoetig` aus. `aufbereiten` löscht einen veralteten Unter-Index-Ordner nur, wenn er allein `index.md` enthält; sonst bleibt er, `aufbereiten` meldet es auf stderr und `pruefen` weiter `index-aktuell`.

Navigation: vom Root-Index über den Bereichs-Index und (falls vorhanden) den Unter-Index zur Seite. `./brain kennzahlen` meldet `navigation.sucheNoetig`, wenn selbst nach der Aufteilung ein Index mehr Einträge als die Grenze hat.

**Suche:** `./brain suche <begriffe> [--max <n>]` ist eine einfache Volltextsuche über die Inhaltsseiten in `content/` (Titel, Beschreibung, Text; weder Indizes noch sonstiges Frontmatter), ohne zusätzliche Abhängigkeit und deterministisch. Alle Begriffe müssen auf der Seite vorkommen; Groß-/Kleinschreibung, Akzente und Umlaute werden gefaltet (`Übergabe` findet `ubergabe`, `ß` gilt als `ss`). Gewichtung: Titel vor Beschreibung vor Text (Treffer im Text zählen höchstens zehnmal). Die Ausgabe ist JSON: `anfrage`, `begriffe`, `anzahl` (alle Treffer) und `treffer` (höchstens `--max`, Standard 10) mit `datei`, `titel`, `punkte`, `felder` (wo gefunden) und `stelle` (kurzer Textausschnitt der ersten Fundstelle). Keine Treffer sind kein Fehler (Exit-Code 0, leere Liste); eine leere Anfrage bricht mit Exit-Code 2 ab. Sie ergänzt die Navigation über Indizes und ist keine Vektor- oder Embedding-Suche.

## Seitentypen und Bereiche

Jeder Bereich ist ein Ordner unter `content/`. Ein Ordner entsteht erst, wenn seine erste Seite geschrieben wird (Ausnahme: der Bereich arc42, dessen zwölf Kapitelordner `./brain aufbereiten` samt Index anlegt, sobald `content/arc42/` existiert; siehe „Bereich arc42“).

| Ordner | `type` | Inhalt |
|---|---|---|
| `quellen/` | `quelle` | eine Quellenseite je Quelle (festgelegt, siehe unten) |
| `fachbegriffe/` | `fachbegriff` | Begriffe der Fachdomäne |
| `komponenten/` | `komponente` | Systeme, Module, Schnittstellen |
| `personen/` | `person` | Rollen und Wissensträger |
| `prozesse/` | `prozess` | Abläufe |
| `use-cases/` | `use-case` | Anwendungsfälle |
| `antworten/` | `antwort` | abgelegte Antworten auf Fragen an das Wiki (Skill `brain-query`) |
| `retro/` | `retro` | Retro-Seiten: Messwerte, Auffälligkeiten und Vorschläge zum Unterbau (Skill `brain-retro`) |
| `arc42/` | `arc42` | arc42-Architekturdokumentation als Kapitel-Baum (siehe „Bereich arc42“) |

Weitere Seitentypen und Regeln je Bereich entstehen bei den Ingests und werden dann hier ergänzt.

Ein Typ, der nicht in der Tabelle steht (etwa `thema`), ist ein eigener Typ im Sinn des folgenden Abschnitts: `./brain pruefen` kennt keine Typliste und akzeptiert jeden, auch ihn; er unterliegt der Belegpflicht.

Ein Brain kann eigene Bereiche mit eigenem Seitentyp anlegen, ohne dass die Engine geändert wird:

- Ein Ordner unter `content/` mit Seiten eines frei gewählten `type` ist ein eigener Bereich; die Engine prüft `type` nur auf Vorhandensein, nicht gegen eine Liste. `./brain aufbereiten` legt den `index.md` des Ordners an.
- Projektspezifisches zum Format des Bereichs steht auf der Ziel-Seite (Abschnitte „Bereiche“ und „Anweisungen für den Ingest“); die Engine prüft es nicht.
- Für eigene Typen gilt die Belegpflicht: Aussagen tragen eine Fußnote mit Quellenbeleg; reine Einordnung steht unter `## Überblick`, Bewertung unter `## Einschätzung`.
- Ausgenommen sind nur die festen Typen `antwort`, `ziel`, `pruefkorb` und `retro`. Weitere Ausnahmen setzen eine Änderung der Engine voraus (Liste in `llm-wiki/src/wiki/belegeinheiten.ts`).

### Bereich arc42

`content/arc42/` ist die arc42-Architekturdokumentation als **Kapitel-Baum**: ein Ordner je Kapitel, darin Seiten je Thema (Baustein, Szenario, Entscheidung), auch in Unterordnern. Der Bereich gilt als eingerichtet, sobald der Ordner `content/arc42/` existiert; der erste Aufruf des arc42-Skills (`./brain skill brain-arc42`) legt ihn leer an (zwölf Kapitelordner, keine Seiten); ohne Bereich laufen keine arc42-Prüfungen. Die Kapitelliste ist projektneutral und Teil des Unterbaus; Projektspezifisches steht auf der Ziel-Seite.

```text
content/arc42/
├── index.md                       abgeleitet: Übersicht der Kapitel (./brain aufbereiten)
├── 01-einfuehrung-und-ziele/      je Kapitel ein Ordner mit eigener index.md (abgeleitet)
├── 02-randbedingungen/
├── 03-kontextabgrenzung/
├── 04-loesungsstrategie/
├── 05-bausteinsicht/
├── 06-laufzeitsicht/
├── 07-verteilungssicht/
├── 08-querschnittliche-konzepte/
├── 09-architekturentscheidungen/
├── 10-qualitaetsanforderungen/
├── 11-risiken-und-technische-schulden/
└── 12-glossar/
```

- **Seitentyp** `arc42`: Pflichtfeld `x-brain-kapitel`, eine ganze Zahl von 1 bis 12; sonst gelten alle Regeln der Fachseiten (Pflichtfelder, `sources`, Fußnoten, Belegabdeckung). Die Seite liegt im Ordner ihres Kapitels (auch tiefer in Unterordnern). Verweise auf Fachseiten (Komponenten, Prozesse, Personen) sind Links, keine Kopien.
- **Belegeinheiten:** wie bei Fachseiten (Absatz, Listenelement, Tabellenzeile). Ein Diagramm (Mermaid-Block) ist keine Belegeinheit; seine Aussagen belegt die Tabelle daneben.
- **Deckungsurteil:** Der Skill `brain-arc42` beurteilt ein Kapitel und hält das Urteil im Frontmatter **einer** Seite des Kapitels fest (Feld `x-brain-deckung`), nie in einer gemeinsamen Datei:

  ```yaml
  x-brain-deckung:
    stand: dünn                  # belegt | dünn | leer
    luecken:                     # Liste kurzer Sätze, darf leer sein
      - Schnittstelle zu System X ist nicht beschrieben
    at: 2026-12-09T10:00:00Z     # Zeitpunkt des Urteils (gemessen, UTC)
  ```

  Beurteilt der Agent, zählt das Skript (Seiten, Belegeinheiten). Gibt es mehrere Urteile in einem Kapitel, gilt das mit dem jüngsten `at`. Ein Kapitel ohne Seiten braucht kein Urteil und ist `leer`.
- **Übersicht:** `content/arc42/index.md` ist abgeleitet (ADR 0004) und zeigt je Kapitel Seiten, Belegeinheiten (`<belegt> von <gesamt>`) und den Stand (Spalte „Stand“): `leer` (keine Seite im Kapitelordner, immer ohne Urteil), `nicht leer` (Seiten, aber kein Urteil) oder der Stand des Urteils (`belegt`, `dünn`, `leer`) mit der Zahl der Lücken und, falls veraltet, der Marke `veraltet`, z. B. `dünn (2 Lücken, veraltet)`. Die Spalte „Lücke“ nennt den Lückentext des Urteils (Lücken mit `; ` verbunden, auf 120 Zeichen gekürzt, leer ohne Urteil oder Lücken). Die Kapitelordner haben ebenfalls abgeleitete `index.md`.
- **Veraltetes Urteil:** Hat eine Seite des Kapitels ein späteres `generated.at` als das `at` des Urteils, meldet `./brain hinweise` den Hinweis `deckung-veraltet` (kein Befund, Exit-Code 0); Abhilfe: das Kapitel mit `brain-arc42` neu beurteilen. Das `at` wird darum nach dem Schreiben der Seiten gesetzt.
- **Kennzahlen:** In einem Wiki mit Bereich arc42 enthält `./brain kennzahlen` den Abschnitt `arc42`: `kapitel` (je Kapitel `nr`, `titel`, `stand` = `belegt`, `dünn`, `leer` oder `nicht beurteilt` für Seiten ohne Urteil, `seiten`, `luecken`, `veraltet`) und `gesamt` (Kapitelzahl, Anzahl je Stand, `veraltet`, `anteilBelegt`). `brain-lint` meldet die Deckung je Kapitel als Hinweis (kein Befund) und nennt Quellen, die eine Lücke füllen könnten; `brain-retro` wertet sie aus.
- **Prüfung:** `./brain pruefen` meldet als Befund `arc42-kapitel` ein fehlendes oder ungültiges Kapitelfeld, ein ungültiges Deckungsurteil (unbekannter Stand, Lücken keine Liste von Texten, `at` fehlt), eine Seite im falschen Kapitelordner oder außerhalb der Kapitelordner, eine Seite vom Typ `arc42` außerhalb des Bereichs und eine Seite mit anderem Typ im Bereich. Eine veraltete Übersicht meldet `index-aktuell`.
- **Leitfaden je Kapitel:** `./brain arc42-pruefragen [<kapitel>]` gibt je Kapitel als JSON aus: `zweck`, `standardform`, `pruefFragen`, `darstellung` (kleinste passende Darstellung, Empfehlung statt Pflicht), `abweichung` (`keine`, `ergaenzt`, `ueberschrieben`). Die Daten liegen projektneutral im Unterbau (`llm-wiki/src/wiki/arc42-leitfaden/`, eine Datei je Kapitelgruppe); Quelle sind die arc42-Tipps (`docs/research/quartz-darstellungen-und-arc42.md`). Kapitel 3 verlangt je Nachbarsystem Richtung, Technologie, Takt, Verantwortlichen und Beleg; Kapitel 2 nimmt Rahmenbedingungen auf, Kapitel 1 auch Qualitätsziele.
- **Leitfaden Kapitel 5–8:** Bausteine (5), Szenarien (6) und Umgebungen (7) erhalten je eine Seite; Kapitel 8 je wichtigem Konzept einen Abschnitt oder eine Seite. Das Diagramm bleibt schlank (Namen und Beziehungen), Details stehen in einer Tabelle daneben. Empfohlene Darstellung, jeweils die kleinste passende: Kapitel 5 Tabelle auf Ebene 1, bei Zusammenspiel `flowchart` mit `subgraph`; Kapitel 6 nummerierte Schrittliste, bei mehreren Beteiligten `sequenceDiagram`, Lebenszyklus `stateDiagram-v2`; Kapitel 7 Tabelle Baustein auf Knoten, bei mehreren Knoten `C4Deployment` oder `flowchart`; Kapitel 8 Text, Datenmodell als `erDiagram`. Das sind Empfehlungen, keine Pflicht. Daten: `llm-wiki/src/wiki/arc42-leitfaden/kap-05-08.ts`.
- **Prüffragen anpassen:** Die Ziel-Seite hat dazu den Abschnitt `## arc42-Prüffragen` mit je einer Überschrift `### Kapitel <nr>` und den Fragen als Liste. `### Kapitel <nr>` ergänzt die Standardfragen, `### Kapitel <nr> (überschreiben)` ersetzt sie. Fehlt der Abschnitt, gelten die Standardfragen; eine Änderung dort ändert den Ziel-Stand nicht.
- **Leitfaden Kapitel 9–12:** Kapitel 9 (Architekturentscheidungen) hat je Entscheidung eine eigene Seite (Titel, Status, Datum, Kontext, Entscheidung, Folgen, verworfene Alternativen); das Kapitel führt sie als Tabelle. Kapitel 10 (Qualitätsanforderungen, auch aus Workshops), 11 (Risiken und technische Schulden) und 12 (Glossar) sind Tabellen mit fester Kennung je Zeile, die sich nicht ändert. Empfohlene Darstellung ist jeweils die Tabelle; Mindmap (Kap. 9, 10) und `erDiagram` (Kap. 12) nur bei Bedarf.

### Darstellungen

Seiten zeigen einen Punkt in der kleinsten Darstellung, die ihn klar macht; welche das ist, entscheidet jede Seite. Die Ziel-Seite (Abschnitt „Darstellungen“) legt für das Wiki fest, was bevorzugt wird.

| Darstellung | Wofür | Hinweis |
|---|---|---|
| Tabelle | Eigenschaften, Zuordnungen, Details und Belege | Zeilen sind Belegeinheiten |
| Mermaid `flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `erDiagram` | Abläufe, Nachrichtenfolgen, Zustände, Datenmodell | Namen und Beziehungen |
| Mermaid `C4Context`, `C4Container`, `C4Component`, `C4Deployment` | Kontext, Bausteine, Verteilung | auf Beziehungen Art und Technologie |
| Text-Diagramm im Codeblock | Konsole, Ordnerbäume, einfache Skizzen | wo Mermaid nicht gerendert wird |
| Hinweiskasten (Callout) | Marken, Warnungen, Einordnung | keine Belegeinheit |

- **Regel:** Ein Diagramm bleibt schlank und zeigt Namen und Beziehungen. Beschreibungen, Technologien, Verantwortlichkeiten und Belege stehen in einer Tabelle daneben. Ein Diagramm steht nur da, wo es mehr sagt als ein Satz oder eine Tabelle.
- **Hinweis:** `./brain hinweise` meldet eine Seite vom Typ `arc42`, die ein Mermaid-Diagramm, aber keine Tabelle enthält, als `diagramm-ohne-tabelle` (kein Befund, Exit-Code 0). Eine Tabelle irgendwo auf der Seite genügt; Text-Diagramme und andere Seitentypen prüft der Hinweis nicht. Behebung: die Details und Belege zum Diagramm als Tabelle daneben setzen oder das Diagramm streichen.

### Quellenseite

`content/quellen/<quelle>.md`, wobei `<quelle>` die Kennung aus dem Quellenregister ist. `type: quelle`. Abschnitte:

1. `## Zusammenfassung`: worum es in der Quelle geht, mit Belegen.
2. `## Kernaussagen`: die wichtigsten Aussagen als Liste, jede mit Beleg.
3. `## Fassungen`: je Fassung eine Zeile mit Pfad der Fassung und Datum aus dem Quellenregister, neueste zuerst.
4. `## Verwendet in`: Verweise auf die Seiten, die aus dieser Quelle schöpfen (leer lassen, solange es keine gibt).
5. `## Auslassungen`: jeder nicht ausgewertete Teil der Quelle (Kapitel, Abschnitt, Anhang) mit Stelle und Grund, z. B. „Kapitel 14 – Danksagung: ohne Bezug zum Ziel“. Nie stillschweigend: Was die Ziel-Seite nicht auslassen lässt, wird ausgewertet. Wird nichts ausgelassen, entfällt der Abschnitt. Die Auslassung steht auch im Log. `./brain pruefen` prüft den Abschnitt nicht; er braucht keine Belege (Angabe des Agenten).

Zusätzliches Feld `x-brain-ziel-stand`: der Stand der Ziel-Seite (ihr `x-brain-ziel-stand`), unter dem die Quelle zuletzt vollständig gegen das Ziel gelesen wurde. Der Ingest setzt ihn beim Schreiben der Quellenseite; bei einer neuen Fassung (nur geänderte Stellen gelesen) bleibt er, wie er ist. `./brain hinweise` meldet eine Quellenseite ohne Vermerk oder mit kleinerem Stand als die Ziel-Seite als `ziel-stand-veraltet`: Ob sie zum heutigen Ziel passt, ist dann offen (Abhilfe: Nach-Ingest). Ein Vermerk, der keine ganze Zahl ab 1 oder größer als der Stand der Ziel-Seite ist, ist ein Befund von `./brain pruefen` (`ziel-stand-vermerk`), denn er würde eine spätere Zieländerung verdecken.

### Fachseite

`content/<bereich>/<name>.md`, `type` nach der Tabelle oben, `<name>` aus dem Titel (Kleinbuchstaben, `-`). Eine Seite je Begriff, Komponente, Rolle, Ablauf oder Anwendungsfall; mehrere Quellen ergänzen dieselbe Seite. Abschnitte:

1. Einleitung ohne Überschrift: ein bis drei Sätze, was das ist, mit Belegen.
2. Weitere `##`-Abschnitte nach Bedarf (z. B. `## Aufgabe`, `## Schnittstellen`, `## Probleme`, `## Ablauf`). Jede Aussage aus einer Quelle trägt einen Beleg auf die Fassung, wie bei der Quellenseite.
3. `## Siehe auch` (optional): Verweise auf verwandte Fachseiten.
4. `## Quellen`: Verweise auf die Quellenseiten, aus denen die Seite schöpft.

Bewertungen des Agenten (etwa Risiken für die Modernisierung) stehen in einem eigenen Abschnitt `## Einschätzung` ohne Belege und sind als Einschätzung erkennbar.

### Antwortseite

`content/antworten/<name>.md`, `type: antwort`, `<name>` aus der Frage (Kleinbuchstaben, `-`). Schreibt der Skill `brain-query`, wenn die Kuratierenden eine Antwort behalten wollen; `x-brain-skill: brain-query/v<n>`, die Frage wörtlich in `x-brain-frage`. Sie fasst Wiki-Seiten zusammen und erfindet nichts dazu. Abschnitte:

1. Einleitung ohne Überschrift: die Antwort in ein bis drei Sätzen, mit Belegen.
2. Weitere `##`-Abschnitte nach Bedarf (z. B. `## Gesichert`, `## Offen`). Jede Aussage trägt den Beleg der Wiki-Seite, aus der sie stammt: `sources`-Eintrag mit derselben Fassung (`resource`) und Stelle (`x-brain-stelle`) wie dort, Fußnote auf die `id`.
3. `## Einschätzung` (optional): Schlüsse des Agenten ohne Belege, als Einschätzung erkennbar.
4. `## Grundlage`: Verweise auf die Wiki-Seiten, auf denen die Antwort beruht.

Ändern sich die zugrunde liegenden Seiten, kann die Antwort veralten; sie wird dann neu beantwortet statt geflickt (neues `generated.at`). `./brain hinweise` meldet eine Antwortseite als `antwort-veraltet`, sobald eine Seite, auf die sie verweist, ein späteres `generated.at` hat.

### Retro-Seite

`content/retro/<JJJJ-MM-TT>-<quelle oder paket>.md`, `type: retro`, `sources: []` (sie wertet Ingests aus, nicht Quellen). Schreibt der Skill `brain-retro`; `x-brain-skill: brain-retro/v<n>`. Titel `Retro <JJJJ-MM-TT> <quelle oder paket>`, damit der Index chronologisch sortiert. Zusätzliche Felder:

```yaml
x-brain-retro-zu: [workshop-zielbild]   # Kennungen der ausgewerteten Quellen
x-brain-messwerte:                      # fehlende Werte: null
  dauer_min: 25                        # Dauer der Ingests in Minuten
  tokens: null                         # Tokenverbrauch, falls der Agent ihn meldet
  quellen: 1                           # ausgewertete Quellen
  seiten: 6                            # neu geschriebene oder ergänzte Seiten
  belege: 40                           # neue sources-Einträge
  befunde: 3                           # Befunde von ./brain pruefen vor der Korrektur
  korrekturschleifen: 1
  marken_widerspruch: 0
  marken_unbelegt: 0
  index_max_eintraege: 7               # aus ./brain kennzahlen
```

Abschnitte:

1. Einleitung ohne Überschrift: was ausgewertet wurde und das Ergebnis in einem Satz.
2. `## Messwerte`: Tabelle Messwert, Wert, Herkunft (z. B. Log, Commit, `./brain kennzahlen`); fehlende Werte als „nicht gemeldet“.
3. `## Auffälligkeiten`: je eine Liste zu jeder Auswertungsfrage des Skills `brain-retro` (Schritt 3).
4. `## Umgesetzt`: automatisch umgesetzte Verbesserungen mit Commit-Nachricht und ab welcher Skill-Version sie gelten.
5. `## Offene Vorschläge`: alle noch offenen Vorschläge, auch übernommene aus früheren Retros, je mit Grenze (warum nicht automatisch) und Nutzen. Ohne Vorschläge: „Keine offenen Vorschläge.“
6. `## Erledigt` (optional): Vorschläge, die seit der vorigen Retro umgesetzt oder verworfen wurden.

Verweise auf Wiki-Seiten wie üblich; Commits werden mit ihrer Nachricht genannt, nicht verlinkt.

### Ziel-Seite

`content/ziel.md`, `type: ziel`, `sources: []` (sie gibt Entscheidungen der Kuratierenden wieder, keine Quelle). Schreibt der Skill `brain-ziel` nach Bestätigung durch die Kuratierenden; `x-brain-skill: brain-ziel/v<n>`. Sie ist der einzige Ort für Projektspezifisches. Abschnitte:

1. `## Ziel`: Zweck des Wikis und das Ergebnis, auf das es hinarbeitet.
2. `## Perspektive`: die Rolle, aus der gelesen und bewertet wird.
3. `## Bereiche`: je Bereich Ordner und ein Satz, was hineingehört.
4. `## Anweisungen für den Ingest`: worauf bei jeder Quelle zu achten ist, was ausgelassen werden darf.
5. `## Offene Fragen`: was das Wiki beantworten soll (darf leer sein).

Verweise auf Bereichsordner erst setzen, wenn der Ordner existiert.

Grenze für Indizes: Feld `x-brain-index-grenze`, eine ganze Zahl ab 2 (optional, Standard 100); siehe „Indizes“. `kennzahlen` und die Retro messen die Navigation gegen diese Grenze.

Grenze für „großes Blatt“ bei Excel: Feld `x-brain-excel-zeilen`, eine ganze Zahl ab 2 (optional, Standard 50); siehe „Excel“ bei den Belegen.

Stand: Feld `x-brain-ziel-stand`, eine ganze Zahl ab 1. Die erste Ziel-Seite hat Stand 1; `brain-ziel` erhöht ihn um 1, wenn sich Ziel, Perspektive, Bereiche oder Anweisungen für den Ingest inhaltlich ändern, also das, was der Ingest aus einer Quelle auswählt. Reine Umformulierungen und Änderungen an den Offenen Fragen lassen ihn unverändert. Nicht `generated.at` als Stand: Es wechselt bei jeder Bearbeitung und würde sonst alle Quellenseiten als veraltet melden; ein Zähler ist außerdem eindeutig vergleichbar, ohne Zeitzonen und Uhrabweichungen. Fehlt der Stand oder ist er keine ganze Zahl ab 1, meldet `./brain hinweise` die Ziel-Seite selbst als `ziel-stand-veraltet`.

## Log

`content/log.md` (OKF-reserviert) hat kein Concept-Frontmatter außer `title` und `description`. Neueste Einträge zuerst, je Tag eine Überschrift `## JJJJ-MM-TT`, darunter je Ingest eine Zeile: was ingestiert wurde, welche Seiten entstanden, Auffälligkeiten. Ein Lint-Lauf (Skill `brain-lint`) bekommt ebenfalls eine Zeile, beginnend mit `Lint`: Befunde und Hinweise vorher, was behoben, was markiert und was vorgeschlagen wurde.

`log.md` ist abgeleitet (ADR 0004) und wird nie von Hand geändert. Jeder Ingest und jeder Lint legt mit `./brain protokoll "<Zeile>"` eine eigene Datei `protokoll/<JJJJ-MM-TT>T<hhmmss>Z-<kürzel>.md` an (Text der Zeile, mehrere Zeilen erlaubt; Uhrzeit UTC, Kürzel zufällig). Parallele Sessions legen so nur neue Dateien an, die Git ohne Konflikt zusammenführt. `./brain aufbereiten` fasst alle Einträge zu `log.md` zusammen (Tage absteigend, im Tag nach Uhrzeit absteigend), `./brain pruefen` meldet ein veraltetes `log.md` (`log-aktuell`). Ein altes, von Hand gepflegtes `log.md` (ohne den Erzeugt-Hinweis) übernimmt `aufbereiten` einmalig: je Listenelement ein Eintrag `<Tag>T000000Z-alt-<nr>.md` (Zeilen ohne Tagesüberschrift unter `## Ohne Datum`). Die Namen sind aus Tag und Position abgeleitet, damit zwei parallele Übernahmen identisch ausfallen.

### Paralleles Arbeiten

Abgeleitet und deshalb nach jedem Merge neu zu erzeugen sind `index.md`, `pruefkorb.md` und `log.md`; bei Konflikten in ihnen eine Seite nehmen und `./brain aufbereiten` ausführen. Kennungen von Marken (`W-`/`U-`) vergeben parallele Sessions unabhängig voneinander und können dieselbe Nummer wählen; `./brain pruefen` meldet das als `marken-kennung` (dieselbe Kennung, abweichender Titel). `./brain marken-umbenennen <kennung> <seite>` gibt der Marke auf der angegebenen Seite die nächste freie Kennung und ersetzt die alte auf dieser Seite überall, auch in Verweisen im Text. Steht dieselbe Kennung mit gleichem Titel auf mehreren Seiten (gewollt bei Widersprüchen, die beide Seiten markieren, oder nach einem Merge), betrifft der Aufruf nur die angegebene Seite: Die Umbenennung erfolgt seitenweise, Verweise auf anderen Seiten bleiben unverändert und müssen bei Bedarf dort mit eigenem Aufruf nachgezogen werden. Danach `./brain aufbereiten` und `./brain pruefen`. Ein Konflikt in `raw/markenregister.json` ist harmlos: eine Seite nehmen, `marken-kennung` rechnet immer mit dem Maximum aus Register und Seiten. Ablauf: README, „Parallele Arbeit zusammenführen“.
