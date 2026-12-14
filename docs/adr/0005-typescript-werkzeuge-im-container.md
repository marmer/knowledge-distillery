# Wiki-Werkzeuge in TypeScript, ausgeführt im Container

Der Befehl `wiki` ist in TypeScript geschrieben und läuft auf Node 26 ohne Build-Schritt. Er wird nie mit lokal installierten Werkzeugen ausgeführt, sondern immer in einem Docker-Container. Damit hängt das Projekt nicht davon ab, was auf einem bestimmten Rechner eingerichtet ist. Wir haben TypeScript statt Python gewählt, weil die Wiki-Oberfläche (Quartz) Markdown mit unified/remark verarbeitet: Die Prüfung nutzt dieselbe Bibliothek und löst Links damit genau so auf wie die Oberfläche. Außerdem passt Playwright für spätere Tests der Oberfläche zu TypeScript.

## Considered Options

- **Python:** verworfen. Python ist bei PDF und Office etwas stärker. Im Repo kommt es aber nur in zwei Infrastruktur-Tests vor, und die Link-Auflösung würde von der in Quartz abweichen.
- **Werkzeuge lokal installieren:** verworfen, weil das Projekt dann von der Einrichtung des jeweiligen Rechners abhängt.

## Consequences

- Das Docker-Image wird so in Schichten gebaut, dass Abhängigkeiten nur neu installiert werden, wenn sich `package.json` oder der Lockfile ändern. Der Quellcode wird beim Aufruf eingehängt.
- Externe Quellen, etwa ein synchronisierter OneDrive-Ordner, müssen beim Aufruf schreibgeschützt in den Container eingehängt werden.
- Die bestehenden Python-Tests bleiben vorerst bestehen und werden erst mit dem Umbau der Tests für die Oberfläche umgestellt.

## Nachtrag: Abhängigkeiten je Adapter (Stand Spec #290)

Die Spec nannte zum Start nur `yaml`, `unified`/`remark` und `pdfjs-dist`. Mit den Adaptern kamen weitere Pakete hinzu; jedes hat genau einen Zweck, alle sind in `llm-wiki/package.json` exakt gepinnt und liegen nur im Container.

| Paket | Wofür | Warum dieses |
|---|---|---|
| `yaml` | Frontmatter lesen und schreiben | erhält Reihenfolge und unbekannte Felder |
| `unified`, `remark-parse`, `remark-gfm`, `remark-frontmatter`, `remark-stringify`, `mdast-util-to-string`, `unist-util-visit` | Seiten und Markdown-Auszüge parsen und schreiben (Verweise, Fußnoten, wörtliche Prüfung) | dieselbe Bibliothek wie Quartz, Links werden gleich aufgelöst |
| `pdfjs-dist` | PDF-Adapter (Text je Seite) | Referenzimplementierung, reines JavaScript, kein Systemwerkzeug |
| `mammoth` | Word-Adapter (`.docx` → HTML) | bewährte, reine JS-Umwandlung mit Überschriften und Tabellen |
| `rehype-parse`, `rehype-remark` | Word-Adapter: HTML von mammoth → Markdown | bleibt im unified-Ökosystem, Stellenmarken entstehen wie beim Markdown-Adapter |
| `jszip`, `@xmldom/xmldom` | Excel- und PowerPoint-Adapter (ZIP-Paket öffnen, XML lesen; gemeinsame Hilfe `auszug/adapter/office.ts`) | ohnehin schon transitive Abhängigkeiten von mammoth, daher kein neuer Lieferant; eigene Auswertung statt großer Office-Bibliotheken |

Ein neuer Adapter darf ein Paket hinzufügen, wenn es reines JavaScript ist (kein Systemwerkzeug im Image) und exakt gepinnt wird; er ergänzt dann diese Tabelle.

## Nachtrag: Typecheck als Prüfwerkzeug, kein Build-Schritt (Stand Spec #290, Nachtrag 4)

Node entfernt die Typen zur Laufzeit nur, prüft sie aber nicht. Deshalb prüft `./wiki typecheck` den Unterbau (Quellcode und Tests) mit `tsc`; `./wiki test` führt ihn vor den Tests aus.

- `typescript` und `@types/node` (passend zu Node 26; Hauptversionswechsel siehe ADR 0010) sind exakt gepinnte Entwicklungsabhängigkeiten in `llm-wiki/package.json` und liegen wie die übrigen Pakete in der `npm ci`-Schicht des Images; das Image-Tag hängt weiter nur an Dockerfile, Manifest und Lockfile.
- `llm-wiki/tsconfig.json` setzt `noEmit` und den strikten Modus, dazu `allowImportingTsExtensions`, `erasableSyntaxOnly` und `verbatimModuleSyntax`, passend zu Nodes Typ-Entfernung: Syntax, die Node nicht entfernen kann (Enums, Parameter-Properties), meldet der Typecheck schon vorher. `lib` enthält `dom`, weil die Typen von `@xmldom/xmldom` die globalen DOM-Typen voraussetzen.
- `tsc` erzeugt nichts und ist kein Build: Zur Laufzeit läuft weiter der Quellcode selbst, und es gibt kein `dist`.

## Nachtrag: Stil und Formatierung, `./wiki stil` (Stand Spec #290, Nachtrag 5)

Der Unterbau hatte einen Typecheck, aber keine einheitliche Formatierung und kein Lint. `./wiki stil [<pfad>…] [--korrigieren]` schließt das, ebenfalls nur im Container.

- **Biome** (`@biomejs/biome`, exakt gepinnt in `llm-wiki/package.json`, damit in der `npm ci`-Schicht) prüft und formatiert TypeScript und JSON des Unterbaus: ein Werkzeug für Lint und Format, ohne Plugin-Sammlung. **ruff** (exakt gepinnt, eigene Image-Schicht vor dem npm-Teil, in einer virtuellen Python-Umgebung) prüft und formatiert die Python-Tests. Das Image-Tag hängt weiter nur an Dockerfile, Manifest und Lockfile.
- Konfiguration: `llm-wiki/biome.json` und `tests/ruff.toml`; `.editorconfig` gilt für IDE und Agenten und deckt sich mit beiden (Biome liest sie nur im eigenen Konfigurationsordner, deshalb stehen die Werte dort ausdrücklich). Abgeschaltet sind nur Regeln, die Code umschreiben oder gegen die Gewohnheiten des Bestands stehen, ohne Fehler zu finden: Biome `noNonNullAssertion` (der strikte Typecheck prüft `!` bewusst), `useTemplate`, `useImportType` (`import { type X }` ist mit `verbatimModuleSyntax` gültig), `noShadowRestrictedNames` (der Name `toString` stammt aus `mdast-util-to-string`) und `noImplicitAnyLet` (`tsc` strict erkennt den Typ aus dem Kontrollfluss); ruff `E501` (die Zeilenlänge regelt der Formatierer). Alle übrigen empfohlenen Regeln gelten, Warnungen zählen als Fehler.
- `./wiki stil` ändert ohne `--korrigieren` nichts und meldet jeden Verstoß als `Datei:Zeile`; Exit-Code ≠ 0. Fachinhalte (`content/`, `raw/`) bleiben unberührt, auch wenn sie ausdrücklich genannt werden.
- Der Bestand wird in einem eigenen Merge Request ohne inhaltliche Änderung umformatiert (Eintrag in `.git-blame-ignore-revs`); seitdem führt `./wiki test` Typecheck, Stil und Tests in dieser Reihenfolge aus.

### Pre-Commit-Hook (Nachtrag 5)

`.githooks/pre-commit` liegt versioniert im Repo und ruft nur `./wiki stil` auf die gestageten, nicht fachlichen Dateien auf (kein `content/`, `raw/`). Ohne Docker bricht er mit der Meldung „nicht geprüft“ ab. Weil Git versionierte Hooks nie von selbst ausführt, setzt `./wiki` beim Aufruf in einem Klon ohne gesetzten `core.hooksPath` diesen lokal (Klon-Konfiguration) auf `.githooks` und meldet das einmal; ein anders gesetzter Wert wird nie überschrieben, Rückbau mit `git config --unset core.hooksPath`. Der Hook prüft den Arbeitsbaum, nicht den gestageten Stand (die Dateien liegen im eingehängten Repo). `./wiki anlegen` überträgt Hook und Mechanismus. CI gehört nicht dazu.
