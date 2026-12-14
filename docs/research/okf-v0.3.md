# Open Knowledge Format (OKF) v0.3: Rechercheergebnis

Stand: 2026-12-08. Quellen: `SPEC.md` im Repo `open-knowledge-format/open-knowledge-format` (normativ; bis §11.2 wörtlich gelesen, Rest nur als Zusammenfassung), README des Repos, https://okf.md/spec/ (nicht normativer Drittkommentar).

## Einordnung

- Aktuelle Version ist **0.3**, nicht 3.0. Vor 1.0 dürfen Minor-Versionen brechen (v0.3 hat z. B. die Link-Auflösung geändert).
- Herkunft vermutlich Google Cloud (früher `GoogleCloudPlatform/open-knowledge-format`, Beispiele mit BigQuery, Referenz-Agent mit Gemini/ADK). Die Spec selbst nennt keinen Herausgeber und versteht sich als herstellerneutral. Lizenz: Repo sagt Apache-2.0, okf.md sagt MIT (unaufgelöst).
- Zweck laut §1: Wissen „über Daten und Systeme“ (Metadaten, Kontext, kuratierte Einsichten), von Agenten geschrieben und gepflegt. Typen sind offen, es gibt keine feste Taxonomie.

## Format

- **Bundle** = Verzeichnisbaum aus Markdown-Dateien, empfohlen als Git-Repo.
- **Concept** = `.md`-Datei mit YAML-Frontmatter und nicht leerem `type`. Dateien ohne `type` (README, AGENTS.md) werden ignoriert, nicht abgelehnt.
- **Concept-ID** = Pfad ohne `.md` (z. B. `tables/orders`). Keine UUIDs.
- Reservierte Dateien: `index.md` (je Verzeichnis, Liste `* [Titel](url) - Beschreibung`; die Wurzel-`index.md` trägt `okf_version: "0.3"`, `title`, `description`, `license`) und `log.md` (neueste zuerst, `## YYYY-MM-DD`).
- Body: CommonMark + GFM-Tabellen + Fußnoten.

## Felder

- Pflicht: nur `type`.
- Optional: `title`, `description`, `resource`, `tags`, `status` (draft | stable | deprecated), `superseded_by`, `stale_after`, `generated` (`by`, `at`), `verified` (Liste von `{by, at}`), `sources` (Liste mit `resource`, optional `id`, `title`, `author`, `usage_count`, `last_modified`), `usage_window`.
- Erweiterungen als `x-<producer>-<name>`; Konsumenten müssen unbekannte Schlüssel erhalten.
- Akteure: `<producer>/<version>` für Agenten, `human:<id>`, `team:<id>`, `process:<id>`.
- Vertrauensstufe ergibt sich aus `verified`-Ereignissen mit `at >= generated.at`: keins → unverified; nur Maschinen → machine-confirmed; `human:` → human-reviewed.
- Belege auf Aussageebene: Fußnote, deren Label eine `sources[].id` ist, z. B. `[^ga4-schema]`.
- „Attested Computation“: Typ für deterministisch geprüfte Berechnungen; Laufzeit-Details noch nicht spezifiziert.

## Links

- Nur Standard-Markdown-Links `[text](ziel)`. Mit `/` beginnend: relativ zur Bundle-Wurzel; sonst relativ zur Datei.
- §6.1 wörtlich: „Other syntaxes, for example `[[wikilinks]]`, are not links in OKF.“
- Links sind ungetypt und gerichtet; defekte Links werden toleriert.

## Skalierung

- Die Spec definiert **kein** Chunking, Sharding oder Retrieval. Einziges Mittel: `index.md` je Verzeichnis und progressive Offenlegung (Agent liest zuerst Indizes). Das ist dasselbe Muster wie bei Karpathys LLM-Wiki.

## Werkzeuge im Ökosystem

- Referenz-Agent (Python, Google ADK/Gemini), HTML-Visualizer, Agent Skills `okf-generate` und `okf-consume` (auch für Claude Code), `validate.py`. Nicht geprüft: `okflint`, MCP-Bezug.

## Offen / nicht verifiziert

- Herausgeber und Ankündigung im Google Cloud Blog; Lizenz; SPEC-Abschnitte nach §11.2.
