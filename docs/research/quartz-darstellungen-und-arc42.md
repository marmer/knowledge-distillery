# Quartz 5: Darstellungsformen, Mermaid und arc42-Diagramme: Rechercheergebnis

Stand: 2026-12-09. Quellen: Quartz-Repo `jackyzha0/quartz` Tag v5.4.2 (Quellcode und `docs/`, flach geklont und gelesen), Plugin-Repo `quartz-community/obsidian-flavored-markdown` (Stand `main`, Version 2.5.6), npm-Paket `pele` 1.13.0 samt https://pele.run, Mermaid-Doku https://mermaid.js.org, arc42-Doku https://docs.arc42.org/ (Kapitelseiten `section-1` bis `section-12`).

Nicht praktisch geprüft: Es wurde nichts gerendert und kein Container gestartet. Aussagen zur Darstellung stützen sich auf Quellcode und Doku, nicht auf eine gesehene Seite. Ein Rendertest von Pele per Node-Skript wurde von der Umgebung abgelehnt und deshalb nicht durchgeführt.

## Fazit

- Mermaid ist im Standard-Plugin-Satz enthalten (Plugin `@quartz-community/obsidian-flavored-markdown`, Option `mermaid: true` ist Standard). Für den Unterbau ist nichts zu installieren und in `wiki-ui/quartz.config.yaml` nichts zu ändern.
- Gezeichnet wird standardmäßig mit Pele (Mermaid-12.1-kompatibel, selbst gehostet unter `static/`, mit CDN-Rückfall), nicht mit Mermaid.js. Pele nennt alle Mermaid-Typen, darunter flowchart, sequenceDiagram, classDiagram, stateDiagram, erDiagram und C4Context/Container/Component/Dynamic/Deployment.
- Ohne Konfiguration zulässig: Tabellen, Callouts, Fußnoten, Codeblöcke (Text-Diagramme), Mermaid, eingebettete Bilder und SVG als `<img>`.
- Einschränkungen: Pele rendert eigenes Layout (Knotenpositionen weichen von Mermaid ab), keine HTML-Labels, Mermaid-Themes greifen nicht, Klick-Links nur als URL (kein Wikilink-Ziel, nicht belegt), C4 laut Mermaid ohne Legende und mit festem Stil.
- arc42: Je Kapitel genügt meist Tabelle oder kleines Mermaid-Diagramm (Kontext, Bausteine, Ablauf, Verteilung); Kapitel 1, 2, 10, 11, 12 sind laut arc42 selbst Tabellen oder Listen. Details je Kapitel unten.

## 1. Was die Oberfläche standardmäßig darstellt

Ausgangslage im Repo: `wiki-ui/quartz.config.yaml` hat `extends: default` und ändert nur `pageTitle`, `locale`, `links.markdownLinkResolution` und die Optionen von `note-properties`. Plugins mit Standardwerten kommen aus `quartz.config.default.yaml` des Quartz-Repos. Der Dockerfile klont v5.4.2, führt `npm ci` und `npx quartz plugin install` aus.

| Form | Dargestellt? | Beleg |
|---|---|---|
| Mermaid-Fence | ja, Standard | `github-flavored-markdown` und `obsidian-flavored-markdown` sind im Default `enabled: true` (`quartz.config.default.yaml`, Zeilen mit `order: 30`/`40`). Doku: [Mermaid diagrams](https://quartz.jzhao.xyz/features/Mermaid-diagrams) (im Clone `docs/features/Mermaid diagrams.md`) |
| Text-Diagramme/ASCII | ja, als Codeblock | Codeblöcke werden zur Bauzeit mit Shiki hervorgehoben (`syntax-highlighting`, `order: 20`). Doku: [Syntax Highlighting](https://quartz.jzhao.xyz/features/syntax-highlighting). Zu Monospace-Ausrichtung bei ASCII-Grafik gibt die Doku nichts an (nicht belegt) |
| Tabellen | ja | Plugin `github-flavored-markdown`, Beschreibung in `docs/plugins/GitHubFlavoredMarkdown.md`: „tables, task lists, footnotes, strikethrough" |
| Fußnoten | ja | dieselbe Seite; zusätzlich Inline-Fußnoten `text^[note]` laut `docs/getting-started/whats-new.md` (OFM 2.0) |
| Callouts | ja | [Callouts](https://quartz.jzhao.xyz/features/callouts): Obsidian-Syntax `> [!info] Titel`, 13 Typen, einklappbar. Voraussetzung: `obsidian-flavored-markdown` läuft nach `syntax-highlighting` (Default `order` 40 vs. 20) |
| Bilder | ja | `![[bild.png]]`, `![[bild.png\|alt 100x200]]`, `![](bild.png)` laut `docs/features/Obsidian compatibility.md` |
| Eingebettete SVG-Dateien | ja, als `<img>` | `obsidian-flavored-markdown` CHANGELOG 2.5.5: `![[file.svg]]` wird `<img>`; Skripte und Links im SVG laufen nicht, ein SVG mit eigenem Dark-Mode-Verhalten behält es |
| Rohes `<svg>` im Markdown-Text | nicht belegt | Die Doku erwähnt nur Option `enableInHtmlEmbed` (Wikilinks/Tags in HTML-Blöcken). Ob Inline-SVG durchkommt, steht dort nicht |

## 2. Mermaid in Quartz 5

### Was nötig ist

- Plugin: `@quartz-community/obsidian-flavored-markdown` (OFM). Im Default aktiv. Es ist in `package.json` von Quartz als Abhängigkeit eingetragen (`^2.5.4`), `package-lock.json` pinnt 2.5.4 samt `pele` 1.13.0. Es gibt kein separates Mermaid-Plugin.
- Konfiguration (nur nötig, wenn man abweichen will; laut [Doku](https://quartz.jzhao.xyz/features/Mermaid-diagrams)):

```yaml
plugins:
  - source: "@quartz-community/obsidian-flavored-markdown"
    options:
      mermaid: true            # Standard
      diagramRenderer: pele    # Standard; "mermaid" = Mermaid.js, als deprecated bezeichnet
```

- Reihenfolge: OFM (`order: 40`) muss nach `syntax-highlighting` (`order: 20`) laufen, sonst erscheinen Diagramme nicht (Hinweis in der Mermaid-Doku). `extends: default` behält die Reihenfolge bei.
- Quelle des Standard-Renderers: README und CHANGELOG 2.4.0 des OFM-Plugins ([Repo](https://github.com/quartz-community/obsidian-flavored-markdown)): Pele ist Standard (wie in Obsidian 1.15), Markup `<div class="mermaid">`.
- Hinweis Doku-Widerspruch: `docs/getting-started/whats-new.md` Zeile 133 nennt noch „Mermaid.js default". Die Mermaid-Seite, `upgrading.md`, README und Plugin-Quelltext (`diagramRenderer` Standard `"pele"`) sagen das Gegenteil; maßgeblich ist der Quelltext.

### Unterstützte Typen (Pele)

Laut [Pele Compatibility](https://pele.run/compatibility): „every diagram type built into Mermaid 12.1.0", darunter `flowchart`/`graph`, `sequenceDiagram`, `classDiagram`, `stateDiagram(-v2)`, `erDiagram`, `C4Context`, `C4Container`, `C4Component`, `C4Dynamic`, `C4Deployment`, `architecture-beta`, `mindmap`, `requirementDiagram`, `block`, `timeline`, `gantt`. Die Liste stimmt mit den Dateien in `dist/esm/diagrams/` des Pakets `pele` 1.13.0 überein (u. a. `c4.js`, `er.js`, `sequence.js`). Nicht unterstützt: ZenUML und andere externe Mermaid-Plugins.

### Einschränkungen

- Dark Mode: Pele färbt über CSS-Variablen; `pele.inline.scss` im OFM-Plugin belegt `--pele-bg`, `--pele-fg` usw. mit den Quartz-Variablen (`--light`, `--darkgray`, `--secondary` ...). Laut [Pele-README](https://github.com/obsidianmd/pele) „adapt to theme changes without being re-rendered". Mermaid-Themes greifen nicht; `themeVariables` wirken nur als Serienfarben ([Compatibility](https://pele.run/compatibility)).
- Größe/Zoom: Diagramme skalieren in schmalere Container herunter (Compatibility, „Sizing"). OFM bringt einen Expand-Button, der ein Vollbild-Popup mit Ziehen und Zoom (+/-) öffnet (`diagram-popup.ts`, `diagram-panzoom.ts`). Grenzen laut [Pele Security](https://pele.run/security): Quelltext 50 000 Zeichen, SVG 4 000 000 Zeichen, 5 000 Kanten je Flowchart.
- Layout: Pele nutzt eigenes Layout, Positionen und Kantenverläufe weichen von Mermaid ab. Labels sind SVG-Text mit Zeilenumbruch, fett, kursiv; beliebige HTML-Labels nicht ([Compatibility](https://pele.run/compatibility)).
- Links in Diagrammen: `click`-Anweisungen, die eine URL öffnen, werden unterstützt; JavaScript-Callbacks werden ignoriert. Erlaubt sind relative URLs sowie `http`, `https`, `mailto`, `tel` ([Security](https://pele.run/security)). Pele meldet interne Links (`internal: true`) an die App zurück; ob das OFM-Plugin sie zu Wiki-Seiten auflöst, ist nicht belegt (im Quelltext von `src/scripts/` kein Treffer für `internal`). Bei C4 führt die Mermaid-Doku `link` unter den nicht umgesetzten Funktionen ([C4](https://mermaid.js.org/syntax/c4.html)); ob Pele es umsetzt, ist nicht belegt.

### Skripte aus dem Internet oder offline

- Pele (Standard): `pele.inline.ts` lädt zuerst `static/plugins/obsidian-flavored-markdown/pele/lazy.js` von der eigenen Seite (Quartz 5.1+ kopiert das Verzeichnis als Plugin-Asset beim Bauen) und holt nur die Chunks der Diagrammtypen auf der Seite. Nur bei Fehlschlag Rückfall auf `https://cdn.jsdelivr.net/npm/pele@<Version>/dist/esm/lazy.js` (Konstante `__OFM_PELE_FALLBACK__`, `transformer.ts`). Geladen wird nur auf Seiten mit Mermaid-Fence ([Doku](https://quartz.jzhao.xyz/features/Mermaid-diagrams)).
- Mermaid.js (`diagramRenderer: mermaid`): lädt immer von einem CDN (`mermaid.inline.ts`: `https://cdnjs.cloudflare.com/ajax/libs/mermaid/11.4.0/...`). Für Offline-Betrieb ungeeignet.
- Offline im Container: Pele funktioniert nach der Quelltextlage ohne Internet, solange die Assets im Build liegen. Das wurde nicht gelaufen.

### Auswirkung auf den Docker-Build

- Keine zusätzliche Installation. `pele` kommt als Abhängigkeit von OFM über `npm ci` ins Image (`package-lock.json`, Pele 1.13.0). Weil OFM in `package.json` von Quartz steht, behandelt `npx quartz plugin install` es als Host-Paket (`install-plugins.ts`: `isHostDependency`) und installiert nichts nach `.quartz/plugins`.
- Der Patch im Dockerfile ändert nur `note-properties`, nicht OFM.
- Nicht geprüft: ob die Pele-Assets in der Version 2.5.4 (gepinnt) bereits so kopiert werden wie im gelesenen Stand 2.5.6. Die Selbst-Hosting-Funktion steht seit 2.0.0 im CHANGELOG (Zeile zu `diagramRenderer: "pele"`), die Pele-Standardeinstellung seit 2.4.0.
- Randbefund, nicht Mermaid: `quartz.config.default.yaml` setzt `fontOrigin: googleFonts`, `cdnCaching: true`, `analytics.provider: plausible` und im Footer Links zu GitHub/Discord. Ob die Wiki-Oberfläche damit Internet-Aufrufe macht, wurde nicht geprüft; `wiki-ui/quartz.config.yaml` überschreibt diese Werte nicht.

## 3. arc42: Darstellungen je Kapitel und Mermaid-Eignung

Primärquelle: https://docs.arc42.org/section-1/ bis `section-12/` (englisch; eine deutsche Fassung dort nicht gefunden, `/de/section-5/` liefert 404). Die deutschen Kapitelnamen stammen aus der Aufgabenstellung. Die FAQ-Seiten und die Langtexte der „Practical Tips" wurden nicht gelesen; wiedergegeben sind die Tipp-Titel der Kapitelseiten.

### Mermaid und C4

- [Mermaid C4](https://mermaid.js.org/syntax/c4.html): Syntax „compatible with plantUML"; Typen `C4Context`, `C4Container`, `C4Component`, `C4Dynamic`, `C4Deployment`.
- Grenzen laut derselben Seite: kein vollautomatisches Layout (Positionierung über `UpdateLayoutConfig` mit Formen pro Zeile; `Lay_*` nicht geplant); Stil fest, keine Skin-abhängigen CSS-Farben; `RelIndex` ignoriert den Index; `sprite`, `tags`, `link`, `Legend` als „unfinished" geführt. Eine Reifestufe („experimental") nennt die C4-Seite im gelesenen Text nicht (nicht belegt).
- `architecture-beta`: laut [Doku](https://mermaid.js.org/syntax/architecture.html) „in beta", Syntax kann sich rückwärtsinkompatibel ändern; gedacht für Cloud/CI-CD-Dienste und Gruppen.
- Es gibt in Mermaid kein UML-Verteilungsdiagramm; arc42 nennt es für Kapitel 3.2/7. Ersatz: `C4Deployment` oder `architecture-beta` (Einschätzung).
- Anforderungen: `requirementDiagram` (SysML v1.6) existiert ([Doku](https://mermaid.js.org/syntax/requirementDiagram.html)); `mindmap` ist laut [Doku](https://mermaid.js.org/syntax/mindmap.html) experimentell.

### Tabelle je Kapitel

Spalte „arc42 empfiehlt" folgt den Abschnitten „Form" und den Tipp-Titeln der jeweiligen Kapitelseite. Die Spalte „Kleinste passende Darstellung" ist Einschätzung (siehe unten).

| Kap. | arc42 empfiehlt (Form, Tipps) | Mermaid-Abbildung | Kleinste passende Darstellung |
|---|---|---|---|
| 1 Einführung und Ziele | Kurzbeschreibung, „probably in tabular use-case format"; Tabelle der Qualitätsziele mit Szenarien nach Priorität; Stakeholder-Tabelle (Rolle, Kontakt, Erwartung). Tipps: kompakte Zusammenfassung, nur wesentliche Aufgaben, Aktivitätsdiagramme oder BPMN für funktionale Anforderungen (1-6, 1-7), nummerierte Liste (1-8), nur Top 3-5 Qualitätsziele (1-16) | Aktivitätsdiagramm nur als `flowchart`; BPMN nicht | Tabellen und nummerierte Liste; Flowchart nur bei echtem Ablauf |
| 2 Randbedingungen | „Simple tables of constraints with explanations", gegliedert in technisch, organisatorisch/politisch, Konventionen. Tipps: Folgen klären (2-2), Kategorien unterscheiden (2-5) | keine Diagrammform vorgesehen | Tabelle |
| 3 Kontextabgrenzung | Kontextdiagramme und/oder Tabelle (System, Partner, Ein-/Ausgaben); fachlicher und technischer Kontext getrennt (3-10); technisch: UML-Verteilungsdiagramm plus Zuordnungstabelle Kanal/Ein-/Ausgabe. Tipps: Kontext als Diagramm (3-2), kombiniert mit Tabelle (3-3), Risiken kennzeichnen (3-4), Überblick statt Details (3-5), alle externen Schnittstellen zeigen (3-9), im fachlichen Kontext Datenflüsse statt Abhängigkeiten (3-11), bei vielen Nachbarn clustern (3-7) | `C4Context` oder `flowchart LR` mit Rand-Knoten | Tabelle (Partner, Eingabe, Ausgabe); ab etwa fünf Partnern `flowchart` oder `C4Context` |
| 4 Lösungsstrategie | Kurze Liste oder Tabelle „Qualitätsziel, Szenario, Lösungsansatz, Link zu Details"; Tipps: kompakt, als Tabelle (4-2), begründen (4-6), auf Konzepte/Sichten/Code verweisen (4-4), iterativ wachsen lassen (4-5) | nicht vorgesehen | Tabelle |
| 5 Bausteinsicht | Hierarchie aus Black- und Whitebox, Ebene 1 Pflicht, Überblicksdiagramm plus Tabelle (Name, Verantwortung, optional Schnittstellen, Code); Tipps: Ebene 1 immer (5-3), Verantwortung je Blackbox (5-5), Tabellen für Blackboxen (5-7), nur wenige Bausteine verfeinern (5-27), Code-Zuordnung zu Verzeichnissen (5-13 bis 5-15), Drittsoftware kennzeichnen (5-20) | `flowchart` mit `subgraph` für Whitebox; `C4Container`/`C4Component`; `classDiagram` für Ebene 3 | Tabelle auf Ebene 1; bei Zusammenspiel `flowchart` mit `subgraph` |
| 6 Laufzeitsicht | Szenarien aus: wichtige Anwendungsfälle, kritische Schnittstellen, Betrieb (Start/Stop), Fehlerfälle. Notationen: nummerierte Schrittliste, Aktivitätsdiagramm/Flowchart, Sequenzdiagramm, BPMN/EPK, Zustandsautomat. Tipps: nur wenige Szenarien (6-2), schematisch statt detailliert (6-3), Textnotation (6-9), Sequenzdiagramme (6-11), Swimlanes (6-7) | `sequenceDiagram`, `flowchart`, `stateDiagram-v2`; `C4Dynamic`; Swimlanes über `subgraph` (Pele kennt auch `swimlane-beta`) | Nummerierte Schrittliste; bei mehreren Beteiligten `sequenceDiagram`; Lebenszyklus als `stateDiagram-v2` |
| 7 Verteilungssicht | UML-Verteilungsdiagramm, ersatzweise beliebiges Knoten-/Kanten-Diagramm; Kopie je Umgebung; Zuordnung Baustein zu Infrastruktur (Tabelle, Tipp 7-7). Tipps: Umgebungen dokumentieren (7-3), Knoten erklären (7-8), hierarchisch (7-4) | `C4Deployment` oder `architecture-beta` (beta); `flowchart` mit `subgraph` je Knoten | Tabelle „Baustein auf Knoten"; Diagramm nur bei mehreren Knoten |
| 8 Querschnittliche Konzepte | Frei: Konzeptpapiere, Beispielimplementierungen, Modellausschnitte oder Szenarien. Nur die wichtigsten Themen, „DO NOT ATTEMPT to cover all". Tipps: erklären, wie es funktioniert (8-4), Domänenmodell dokumentieren (8-5, 8-7), mit Glossar kombinieren (8-6), Bausteine und Konzepte verlinken (8-11) | Domänenmodell: `erDiagram` oder `classDiagram`; Zustände: `stateDiagram-v2` | Text mit Überschrift je Konzept; Datenmodell als `erDiagram` |
| 9 Architekturentscheidungen | ADR je wichtiger Entscheidung (Nygard: Titel, Kontext, Entscheidung, Status, Folgen), Liste oder Tabelle; Tipps: nur Relevantes (9-1), Kriterien und verworfene Alternativen (9-2, 9-6), Mind-Map oder Tabelle (9-4), Zeitstempel (9-8) | `mindmap` (experimentell) | Tabelle oder ADR-Seite je Entscheidung |
| 10 Qualitätsanforderungen | Überblick als einfache Tabelle (Kategorie, Beschreibung) oder Mind-Map; Szenarien (Kurzform: Kontext, Quelle/Stimulus, Metrik; Langform nach SEI); Qualitätsbaum laut Tipp 10-2 „deprecated", Mind-Map stattdessen (10-3). Tipps: Nutzungs-, Änderungs- und Fehlerszenarien (10-5 bis 10-7) | `mindmap` für Qualitätsbaum | Tabelle |
| 11 Risiken und technische Schulden | Liste oder Tabelle, nach Priorität, mit Maßnahmen; Tipps zur Suche: Stakeholder, Schnittstellen, Prozesse, Daten, Quellcode (11-1 bis 11-6) | nicht vorgesehen | Tabelle (Risiko, Priorität, Maßnahme) |
| 12 Glossar | Tabelle Begriff und Definition, ggf. Übersetzungsspalten; Tipp 12-3: um grafisches Modell ergänzen; kompakt halten (12-5) | optional `erDiagram`/`classDiagram` | Tabelle |

## Einschätzung

Nicht aus Quellen belegt, sondern eigener Schluss.

- Zulässige Formen im Unterbau: Tabelle, Liste, Callout, Fußnote, Codeblock mit Text-Diagramm (nur mit festbreiter Schrift sinnvoll, die Doku sagt dazu nichts), Mermaid und Bild/SVG als `![[datei.svg]]`. Alles läuft mit dem heutigen `wiki-ui/quartz.config.yaml` ohne Änderung.
- Empfohlene Mermaid-Typen: `flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `erDiagram`, `classDiagram`. Das sind die ältesten, am besten dokumentierten Typen; die Pele-Abdeckung ist laut Pele-Doku vollständig. C4 nur als `C4Context` und `C4Container`, mit Vorbehalt: Mermaid selbst nennt Layout und Funktionsumfang eingeschränkt, Pele hat ein eigenes Layout. `architecture-beta` und `mindmap` vermeiden (beta/experimentell).
- Sinnvoller Standard nach dem arc42-Grundsatz „Relevanz vor Vollständigkeit": zuerst Tabelle, Diagramm erst, wenn die Beziehungen in einer Tabelle nicht lesbar sind. Kapitel 1, 2, 4, 10, 11, 12 brauchen nach arc42 selbst kein Diagramm.
- Textquelle bleibt der Mermaid-Fence; er ist lesbar im Roh-Markdown, diffbar und braucht keine Binärdatei. Die Oberfläche rendert ihn nur im Browser mit JavaScript. Für Konsole und Vorschauen außerhalb des Browsers gilt die Regel aus AGENTS.md (Text-Diagramme in der Konsole).
- Links in Diagrammen nicht als Navigationsmittel einplanen, solange nicht belegt ist, dass Wiki-interne Ziele aufgelöst werden. Verweise besser als Text mit Link unter dem Diagramm.
- Praktische Prüfung offen: eine Seite mit je einem Beispiel pro Typ in der laufenden Oberfläche ansehen (Hell/Dunkel, Popup, Offline mit gesperrtem Netz).

## Offen / nicht verifiziert

- Kein Rendertest (weder Pele per Node noch im Browser).
- Ob die Pele-Assets im gepinnten OFM 2.5.4 beim Bauen nach `static/plugins/obsidian-flavored-markdown/pele/` kopiert werden (gelesen: Stand 2.5.6).
- Wiki-interne Links aus Diagrammen; Pele-Unterstützung für C4-`$link`.
- Inline-`<svg>` im Markdown; Darstellung von ASCII-Grafik in Codeblöcken (Schrift, Zeilenbreite).
- Reifegrad von Mermaid-C4 (die Seite nennt keinen Status).
- arc42: deutsche Fassung, FAQ-Seiten und Langtexte der Tipps nicht gelesen.
- Internet-Zugriffe der Oberfläche über Fonts und Analytics der Standardkonfiguration.
