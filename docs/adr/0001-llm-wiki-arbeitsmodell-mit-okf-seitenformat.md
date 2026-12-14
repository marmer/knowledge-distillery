# LLM-Wiki als Arbeitsmodell, OKF 0.3 als Seitenformat

Wir übernehmen Karpathys LLM-Wiki als Arbeitsmodell (Rohquellen, Wiki und Schema; Ingest, Query und Lint) und schreiben jede Wiki-Seite als OKF-0.3-Concept: YAML-Frontmatter mit `type`, `sources`, `generated`, `verified` und `status`, Belege als Fußnoten auf `sources[].id` und Standard-Markdown-Links statt `[[Wikilinks]]`. Die beiden Ansätze konkurrieren nicht miteinander: Karpathy legt fest, wie gearbeitet wird, und lässt das Seitenformat offen. OKF füllt diese Lücke mit Herkunft und Prüfstatus, und die sind nötig, weil Aussagen in einem Kundenangebot bis zur Rohquelle belegbar sein müssen.

## Considered Options

- **Nur Karpathy, freies Seitenformat:** verworfen, weil es keine einheitliche Konvention für Herkunft und Prüfstatus gibt.
- **OKF-Frontmatter, aber Wikilinks behalten:** verworfen, weil OKF Wikilinks laut §6.1 nicht als Links anerkennt und Quartz Standard-Links ohnehin auflöst.
- **OKF als Lösung für große Datenmengen:** OKF definiert keine Suche und kein Chunking, sondern nutzt dieselbe `index.md`-Strategie wie Karpathy. Bei großen Datenmengen hilft deshalb nicht das Format, sondern ein Suchwerkzeug.

## Consequences

OKF ist noch vor 1.0, und Minor-Versionen dürfen brechen. Wir halten 0.3 fest (`okf_version: "0.3"` in der Wurzel-`index.md`) und migrieren nur bewusst auf eine neue Version.
