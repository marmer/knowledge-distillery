# LLM-Wiki in der Praxis: Rechercheergebnis

Stand: 2026-12-08. Methode: Repos per `git clone --depth 1` gelesen (README, AGENTS.md/CLAUDE.md, SKILL.md, Teile des Quellcodes), Gist-Kommentare über die GitHub-API (1183 Kommentare, 2026-04-04 bis 2026-12-08). Sterne und letzter Push laut GitHub-API am selben Tag.

## Was Karpathy selbst vorgibt

- Seitentypen nur beispielhaft: „Summaries, entity pages, concept pages, comparisons, an overview, a synthesis“; `index.md` nach Kategorie, `log.md` chronologisch. ([Gist](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f))
- Zitieren: nur „synthesizes an answer with citations“, ohne Format. ([Gist](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f))
- Suche: `index.md` reicht „at moderate scale (~100 sources, ~hundreds of pages)“, danach qmd oder ein selbstgebautes Suchskript. ([Gist](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f))
- Große Quellen, Chunking, Re-Ingest geänderter Quellen: nicht behandelt. ([Gist](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f))
- Karpathy hat im Kommentar-Thread nicht selbst geantwortet (kein Kommentar von `karpathy` in den 1183 Kommentaren; API-Abfrage).

## Untersuchte Implementierungen

| Repo | Sterne | Art | Letzter Push |
|---|---|---|---|
| [nashsu/llm_wiki](https://github.com/nashsu/llm_wiki) | 22 170 | Desktop-App (Tauri/TS) | 2026-10-21 |
| [AgriciDaniel/claude-obsidian](https://github.com/AgriciDaniel/claude-obsidian) | 17 030 | Claude-Code-Plugin + Python-Kern | 2026-12-06 |
| [Ar9av/obsidian-wiki](https://github.com/Ar9av/obsidian-wiki) | 3 871 | Skill-Sammlung + CLI | 2026-12-08 |
| [SamurAIGPT/llm-wiki-agent](https://github.com/SamurAIGPT/llm-wiki-agent) | 3 759 | CLAUDE.md + Python-Tools | 2026-12-07 |
| [Astro-Han/karpathy-llm-wiki](https://github.com/Astro-Han/karpathy-llm-wiki) | 2 887 | Ein Agent Skill | 2026-07-23 |
| [atomicstrata/llm-wiki-compiler](https://github.com/atomicstrata/llm-wiki-compiler) | 2 311 | CLI/SDK/MCP (TS) | 2026-12-08 |
| [axoviq-ai/synthadoc](https://github.com/axoviq-ai/synthadoc) | 1 962 | Server + Obsidian-Plugin (Python) | 2026-12-08 |
| [lucasastorian/llmwiki](https://github.com/lucasastorian/llmwiki) | 1 820 | MCP-Server + Web-App | 2026-11-10 |
| [nvk/llm-wiki](https://github.com/nvk/llm-wiki) | 1 598 | Claude-Code-Plugin | 2026-10-25 |

Acht von neun Repos sind im April 2026 angelegt; das SamurAIGPT-Repo stammt laut API von 2023, vermutlich umgewidmet (nicht geprüft). Sterne sind kein Reifebeleg: viele Kommentare im Gist sind Eigenwerbung für solche Repos (z. B. [Kommentar 6085264](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6085264#gistcomment-6085264), [Kommentar 6100522](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6100522#gistcomment-6100522)).

## 1. Seitentypen und Layout

Kern, der fast überall gleich ist: `raw/` (unveränderlich), `wiki/index.md`, `wiki/log.md`, `wiki/overview.md`, `sources/`, `entities/`, `concepts/`, plus ein Ordner für gespeicherte Antworten.

- **SamurAIGPT**: `sources/ entities/ concepts/ syntheses/` + `overview.md`; Typen `source | entity | concept | synthesis`. Quellseite hat feste Abschnitte „Key Claims“, „Key Quotes“, „Contradictions“; Sondervorlage für Meeting-Notizen mit „Decisions Made“ und „Action Items“. ([CLAUDE.md](https://github.com/SamurAIGPT/llm-wiki-agent/blob/main/CLAUDE.md))
- **nashsu**: `entities/ concepts/ sources/ queries/ synthesis/ comparisons/` + `overview.md`, zusätzlich `purpose.md` (Ziele, Leitfragen, Scope) neben `schema.md`. ([README](https://github.com/nashsu/llm_wiki/blob/main/README.md))
- **claude-obsidian**: `sources/ entities/ concepts/ questions/` + `overview.md` + `hot.md` (kurzer Sitzungskontext); Typen u. a. `question` („scoped answer with visible evidence status“), `comparison`, `overview`. Getrennte **Claim-Ledger** (`meta/ledgers/claim-ledger.json`) mit stützenden und widersprechenden Quellen je Aussage. ([WIKI.md](https://github.com/AgriciDaniel/claude-obsidian/blob/main/WIKI.md))
- **Ar9av**: `concepts/ entities/ skills/ references/ synthesis/ journal/ projects/`; jede Seite hat einen Abschnitt `## Open Questions`. ([AGENTS.md](https://github.com/Ar9av/obsidian-wiki/blob/main/AGENTS.md), [skills/llm-wiki/SKILL.md](https://github.com/Ar9av/obsidian-wiki/blob/main/skills/llm-wiki/SKILL.md))
- **atomicstrata**: vier Seitenarten `concept`, `entity`, `comparison`, `overview`; „terminology“ fällt unter `concept`. ([page-types.mdx](https://github.com/atomicstrata/llm-wiki-compiler/blob/main/docs/concepts/page-types.mdx))
- **Astro-Han**: keine Typen, sondern Themenordner `wiki/<topic>/<article>.md` (nur eine Ebene); Widersprüche als Block `> **Status: Disputed**` bzw. `Outdated` direkt unter der Aussage. ([SKILL.md](https://github.com/Astro-Han/karpathy-llm-wiki/blob/main/SKILL.md), [article-template.md](https://github.com/Astro-Han/karpathy-llm-wiki/blob/main/references/article-template.md))
- **nvk**: `wiki/concepts/ topics/ references/ theses/`, getrennt davon `inventory/entities/` (Personen, Organisationen) und `inventory/candidates/` (offene Fragen, Aufgaben). Glossar nur als generiertes Ausgabeartefakt (`output/`, `type: glossary`). ([AGENTS.md](https://github.com/nvk/llm-wiki/blob/master/AGENTS.md))
- **synthadoc**: Widerspruch als Seitenstatus (`status: contradicted`) in einem Lebenszyklus `draft → active → contradicted / stale → archived`; `ROUTING.md` ordnet Wiki-Zweige zu. ([README](https://github.com/axoviq-ai/synthadoc/blob/main/README.md))

Befund zu den gefragten Typen:

- **Entities/Concepts/Overview/Synthesis**: Standard, in 7 von 9 Repos.
- **Widersprüche**: nirgends als eigene Sammelseite; immer am Ort der Aussage (Abschnitt, Callout, Status-Feld oder Ledger) und per Lint gesucht.
- **Offene Fragen**: als Abschnitt je Seite (Ar9av), als Seitentyp `question` (claude-obsidian) oder als Inventar-Datensatz (nvk).
- **Entscheidungen**: nur als Abschnitt in Meeting-Vorlagen (SamurAIGPT). Ar9avs `wiki-decisions` ist etwas anderes (Gate für Suchergebnisse). ([AGENTS.md](https://github.com/Ar9av/obsidian-wiki/blob/main/AGENTS.md))
- **Glossar**: in keinem Repo als gepflegter Seitentyp gefunden.
- **Personen-Register mit Rolle/„wer weiß was“**: in keinem Repo gefunden. Personen sind überall nur eine Unterart von `entity`. (Suche nach „glossary“, „people/“, „who knows“, „expert“ über alle Klone; nicht erschöpfend.)

Index-Organisation:

- Flach, nach Kategorie gruppiert, eine Zeile pro Seite: SamurAIGPT, nashsu, claude-obsidian.
- Flach mit Tabelle je Thema (Artikel, Summary, Updated): Astro-Han ([index-template.md](https://github.com/Astro-Han/karpathy-llm-wiki/blob/main/references/index-template.md)).
- **Hierarchisch**: nvk verlangt `_index.md` in jedem Verzeichnis, Master-Index mit Statistik („Indexes are navigation … Read indexes first, never scan blindly“). ([AGENTS.md](https://github.com/nvk/llm-wiki/blob/master/AGENTS.md)) OKF genauso: `index.md` je Verzeichnis; `okf-consume` liest erst den Wurzelindex, dann nur relevante Unterindizes. ([okf-consume](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/skills/okf-consume/SKILL.md))
- Ein Kommentar berichtet, ganz ohne `index.md` zu arbeiten (Agent scannt Summaries/Tags zur Abfragezeit). ([Kommentar 6086743](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6086743#gistcomment-6086743); nicht geprüft)

## 2. Zitieren auf Aussageebene

Formate in der Praxis:

| Repo | Format | Granularität |
|---|---|---|
| SamurAIGPT | `[[Wikilink]]` auf Wiki-Seiten; Quellseite mit `source_file:` | Seite |
| Astro-Han | Kopfzeile `> Raw: [..](../../raw/..)` je Artikel | Artikel |
| Ar9av | `## Sources` am Seitenende; Marker `^[inferred]`, `^[ambiguous]` je Aussage (ohne Marker = „extracted“) | Seite + Aussage-Herkunftsart |
| atomicstrata | `^[datei.md]` je Absatz, `^[datei.md:42-58]` oder `#L42-L58` je Aussage | Absatz / Zeilenbereich |
| synthadoc | `^[datei:L-L]` je Absatz, auch PDF-Seiten | Zeilenbereich |
| lucasastorian | GFM-Fußnote `[^1]: paper.pdf, p.5` | Seite im PDF |
| OKF v0.3 | Fußnote, Label = `sources[].id`, z. B. `[^rev-policy]` | Quelle (ohne Stelle) |

Quellen: [Astro-Han SKILL.md](https://github.com/Astro-Han/karpathy-llm-wiki/blob/main/SKILL.md), [Ar9av SKILL.md](https://github.com/Ar9av/obsidian-wiki/blob/main/skills/llm-wiki/SKILL.md), [atomicstrata citations.mdx](https://github.com/atomicstrata/llm-wiki-compiler/blob/main/docs/concepts/citations.mdx), [synthadoc design.md](https://github.com/axoviq-ai/synthadoc/blob/main/docs/design.md), [lucasastorian test_references.py](https://github.com/lucasastorian/llmwiki/blob/master/tests/unit/test_references.py), [okf-generate](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/skills/okf-generate/SKILL.md).

Prüfung, ob die zitierte Stelle die Aussage trägt (drei Stufen):

1. **Nur Existenz/Syntax**: atomicstrata-`lint` prüft, ob Datei existiert, Bereich gültig und innerhalb der Datei ist. ([citations.mdx](https://github.com/atomicstrata/llm-wiki-compiler/blob/main/docs/concepts/citations.mdx)) OKF-Validator warnt bei Fußnote ohne passende `sources[].id` (W108). ([validate.py](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/skills/okf-generate/scripts/validate.py))
2. **Deterministischer Wortlaut-Abgleich**: Astro-Han, „Grounding Invariant“: jede Zahl, jedes Datum und jedes Zitat (≥ 15 Zeichen) muss wörtlich in der verlinkten Raw-Datei stehen; `scripts/check_evidence.py` sucht per Regex und meldet Verdachtsfälle, entscheidet nicht. Beim Schreiben gilt „locate before you write“: Wert erst in der Quelle finden, dann exakt übernehmen. ([SKILL.md](https://github.com/Astro-Han/karpathy-llm-wiki/blob/main/SKILL.md), [check_evidence.py](https://github.com/Astro-Han/karpathy-llm-wiki/blob/main/scripts/check_evidence.py)) synthadoc zieht vor dem LLM-Aufruf Zahlen und Daten per Regex aus der Quelle („cannot hallucinate“). ([design.md](https://github.com/axoviq-ai/synthadoc/blob/main/docs/design.md))
3. **LLM als Richter**: atomicstrata `eval --suite full` zieht Stichproben von (Aussage, Quellbereich)-Paaren und bewertet 0–2, mit Cache. ([citations.mdx](https://github.com/atomicstrata/llm-wiki-compiler/blob/main/docs/concepts/citations.mdx)) synthadoc „Citation faithfulness audit“ prüft auf Abruf je Aussage, plus ein zweites LLM, das überzogene Aussagen markiert. ([README](https://github.com/axoviq-ai/synthadoc/blob/main/README.md))

Im Gist wird kritisiert, dass „no hallucinated citations“ ohne Seitenzahl-Erhalt nur ein Wunsch ist. ([Kommentar 6085465](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6085465#gistcomment-6085465)) Ein anderer Nutzer trennt Aussagen in `Source` (wörtliches Zitat), `Analysis`, `Unverified`, `Gap`. ([Kommentar 6095277](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6095277#gistcomment-6095277); nicht geprüft)

Interne Links:

- Broken-Link-Lint gibt es fast überall: SamurAIGPT prüft nach jedem Ingest kaputte `[[wikilinks]]` und nicht indizierte Seiten ([CLAUDE.md](https://github.com/SamurAIGPT/llm-wiki-agent/blob/main/CLAUDE.md)); Astro-Han repariert Pfade automatisch, wenn genau ein Treffer existiert, sonst Meldung ([SKILL.md](https://github.com/Astro-Han/karpathy-llm-wiki/blob/main/SKILL.md)); claude-obsidian: „Every linked target must resolve“ ([WIKI.md](https://github.com/AgriciDaniel/claude-obsidian/blob/main/WIKI.md)); OKF meldet W115 „link target … is not in the bundle“, toleriert defekte Links aber beim Lesen ([validate.py](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/skills/okf-generate/scripts/validate.py)).
- Linkformat gespalten: Obsidian-`[[wikilinks]]` (SamurAIGPT, claude-obsidian, Ar9av, atomicstrata) gegen Standard-Markdown-Links (Astro-Han, OKF). nvk schreibt beide auf dieselbe Zeile: `[[slug|Name]] ([Name](../category/slug.md))`. ([AGENTS.md](https://github.com/nvk/llm-wiki/blob/master/AGENTS.md))

## 3. Suche

- **Nur Index + grep**: SamurAIGPT (Index lesen; im Python-Pfad Stichwortsuche, Graph-Nachbarn, max. 15 Seiten) ([query.py](https://github.com/SamurAIGPT/llm-wiki-agent/blob/main/tools/query.py)); Astro-Han verlangt Index **und** Volltextsuche mit Synonymen, bevor „nichts gefunden“ gesagt werden darf ([SKILL.md](https://github.com/Astro-Han/karpathy-llm-wiki/blob/main/SKILL.md)); nvk: erst Indizes, dann „one bounded Grep“ ([query.md](https://github.com/nvk/llm-wiki/blob/master/claude-plugin/commands/query.md)).
- **BM25 lokal**: claude-obsidian (`wiki-retrieve`, eigenes Benchmark-Werkzeug mit Recall@k) ([README](https://github.com/AgriciDaniel/claude-obsidian/blob/main/README.md), [retrieval-evaluation.md](https://github.com/AgriciDaniel/claude-obsidian/blob/main/docs/retrieval-evaluation.md)); lucasastorian: SQLite-FTS ([README](https://github.com/lucasastorian/llmwiki/blob/master/README.md)).
- **Hybrid BM25 + Vektor**: atomicstrata (Chunk-Embeddings, BM25-Rerank, Graph-Erweiterung) ([README](https://github.com/atomicstrata/llm-wiki-compiler/blob/main/README.md)); nashsu (Vektor optional via LanceDB; eigene Angabe: Recall 58,2 % → 71,4 %) ([README](https://github.com/nashsu/llm_wiki/blob/main/README.md)); synthadoc (eigene Angabe: Top-5-Treffer 48 % → 70 %, 20 ms bei 2 000 Seiten; ein Embedding pro Seite, Abschnitts-Embeddings getestet und verworfen) ([README](https://github.com/axoviq-ai/synthadoc/blob/main/README.md), [design.md](https://github.com/axoviq-ai/synthadoc/blob/main/docs/design.md)). Alle Zahlen selbst berichtet, nicht nachgeprüft.
- **qmd**: lokal, BM25 (SQLite FTS5) + Vektor + Query-Expansion + LLM-Reranking, CLI und MCP-Server; Chunks ~900 Tokens mit 15 % Überlappung; Standard-Embedding `embeddinggemma-300M` „English-optimized“, für mehrsprachige Korpora wird Qwen3-Embedding empfohlen. ([qmd README](https://github.com/tobi/qmd/blob/main/README.md)) Keines der neun Repos nutzt qmd fest; ein Gist-Kommentar evaluiert es „for when _index.md stops scaling“. ([Kommentar 6085541](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6085541#gistcomment-6085541))

Wo Index-only bricht (alles Erfahrungsberichte, nicht gemessen):

- „~100–200 pages“, danach sprengt `index.md` den Kontext. ([Kommentar 6110770](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6110770#gistcomment-6110770))
- „works at ~100 pages but breaks when the wiki grows to thousands“; derselbe Autor an anderer Stelle: „works at 20 pages. At 100+ it blows the context window“. ([Kommentar 6085264](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6085264#gistcomment-6085264), [Kommentar 6085372](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6085372#gistcomment-6085372); Autor bewirbt eigenes Produkt)
- „Once you're past a few hundred pages … The index helps early on but it doesn't scale.“ ([Kommentar 6079689](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6079689#gistcomment-6079689))
- „at under 50 docs, the wiki alone is enough … earns its keep at 500+ docs when grep gets slow“. ([Kommentar 6081913](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6081913#gistcomment-6081913))
- Ab ~1 000 Dokumenten verbrauche die Relevanzauswahl zu viel Kontext; Eingrenzung solle deterministisch sein (Tags, Metadaten), nur das Schlussfolgern per LLM. ([Kommentar 6109752](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6109752#gistcomment-6109752))
- Technische Grenze im Code: nashsu kürzt den Index im Prompt auf 32 000 Zeichen (`WIKI_INDEX_PROMPT_MAX_CHARS`). ([ingest.ts](https://github.com/nashsu/llm_wiki/blob/main/src/lib/ingest.ts))

## 4. Große Quellen und Re-Ingest

Große Quellen:

- **Ganz in einen Prompt**: SamurAIGPT schickt die ganze Quelle in einen Aufruf, kein Chunking. ([ingest.py](https://github.com/SamurAIGPT/llm-wiki-agent/blob/main/tools/ingest.py))
- **Abschneiden mit Markierung**: atomicstrata kürzt beim Ingest auf 100 000 Zeichen (`MAX_SOURCE_CHARS`, per Env änderbar) und speichert `truncated`/`originalChars`; „Prompt budgeting and ingest truncation metadata make large sources explicit“. ([constants.ts](https://github.com/atomicstrata/llm-wiki-compiler/blob/main/src/utils/constants.ts), [README](https://github.com/atomicstrata/llm-wiki-compiler/blob/main/README.md)) synthadoc kürzt Sitzungsprotokolle bei 400 000 Zeichen, „No chunking in v1.1“. ([design.md](https://github.com/axoviq-ai/synthadoc/blob/main/docs/design.md))
- **Chunking mit rollendem Digest**: nashsu teilt Quellen über dem Budget in 12 000–60 000-Zeichen-Stücke an Überschriften, analysiert jedes Stück mit Überlappung und fortgeschriebenem Dokument-Digest (Gliederung u. a. Entities, Claims, Contradictions, Open Questions), mit Checkpoint zum Fortsetzen. ([ingest.ts](https://github.com/nashsu/llm_wiki/blob/main/src/lib/ingest.ts), [text-chunker.ts](https://github.com/nashsu/llm_wiki/blob/main/src/lib/text-chunker.ts))
- **Auslagern statt einlesen**: nvk legt große Daten als `datasets/<slug>/MANIFEST.md` mit Stichproben ab statt als Raw-Seite. ([AGENTS.md](https://github.com/nvk/llm-wiki/blob/master/AGENTS.md))
- **Eine Seite pro Kapitel**: in keinem Repo als fester Mechanismus gefunden. Karpathy nennt „filing each chapter as you go“ nur als Anwendungsbeispiel. ([Gist](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)) Ein Kommentar fordert für 400-Seiten-Bücher einen Vorab-Retrieval-Schritt beim Ingest. ([Kommentar 6110770](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f?permalink_comment_id=6110770#gistcomment-6110770))

Geänderte Quellen:

- SHA-256 je Quelle, unveränderte werden übersprungen: SamurAIGPT (`tools/refresh.py`, Hash-Cache) ([refresh.py](https://github.com/SamurAIGPT/llm-wiki-agent/blob/main/tools/refresh.py)), nashsu (inkl. Ordner-Watcher) ([README](https://github.com/nashsu/llm_wiki/blob/main/README.md)), atomicstrata (`state.json`, `refresh --stale`) ([README](https://github.com/atomicstrata/llm-wiki-compiler/blob/main/README.md)), claude-obsidian (inhaltsadressiert, `.raw/` nur anlegen, nie ersetzen) ([WIKI.md](https://github.com/AgriciDaniel/claude-obsidian/blob/main/WIKI.md)).
- Ar9av speichert je Quelle `pages_created`/`pages_updated` in `.manifest.json`, damit ein Re-Ingest die betroffenen Seiten findet. ([SKILL.md](https://github.com/Ar9av/obsidian-wiki/blob/main/skills/llm-wiki/SKILL.md))
- synthadoc ersetzt beim Re-Ingest nur die Abschnitte, die diese Quelle zitieren, und behält alten Text, falls sonst Sätze verloren gingen. ([design.md](https://github.com/axoviq-ai/synthadoc/blob/main/docs/design.md))
- Astro-Han: Raw bleibt unveränderlich, neue Fassung = neue Raw-Datei; alte Aussagen bekommen `Status: Outdated` statt still überschrieben zu werden. ([SKILL.md](https://github.com/Astro-Han/karpathy-llm-wiki/blob/main/SKILL.md))
- nvk-Lint markiert Seiten als veraltet, wenn eine Quelle ein neueres `ingested:` hat als das `updated:` der Seite. ([lint.md](https://github.com/nvk/llm-wiki/blob/master/claude-plugin/commands/lint.md))

## Offen / nicht verifiziert

- Leistungs- und Recall-Zahlen von nashsu, synthadoc und claude-obsidian sind Eigenangaben.
- Alle Skalierungsgrenzen (20 / 100–200 / 500 / 1 000 Seiten) sind Meinungen aus Gist-Kommentaren, oft mit Produktwerbung; niemand hat das gemessen.
- „Kein Glossar, kein Personen-Register“ beruht auf grep über die neun Klone, nicht auf vollständiger Lektüre. Weitere Repos (z. B. `sdyckjq-lab/llm-wiki-skill`, chinesisch, 2 622 Sterne) nicht gelesen.
- Gist-Kommentare per API gelesen; ein API-Aufruf scheiterte mit HTTP 502, die Kommentarliste kam aber vollständig bis 2026-12-08.

## Folgerungen für uns

**Seitentypen zum Start** (klein anfangen, wie fast alle Repos):

- `quellen/` (eine Seite je Quelle), `begriffe/` (Konzepte; das Glossar ist dann der Abschnitt „Begriffe“ in `index.md`, keine eigene Datei), `personen/` und `gremien/` (Entities), `overview.md`, `index.md`, `log.md`.
- Ein **Personen-Register mit Rolle und „wer weiß was“** müssen wir selbst entwerfen; kein Vorbild gefunden. Vorschlag: `personen/<name>.md` mit Frontmatter `rolle`, `gremien`, `ansprechbar_fuer` und Rückverweis auf Quellen.
- Widersprüche und offene Fragen **nicht** als Sammelseite, sondern am Ort: Status-Block unter der Aussage (wie Astro-Han) und Abschnitt `## Offene Fragen` je Seite (wie Ar9av); Lint erzeugt daraus bei Bedarf eine Liste.
- `entscheidungen/` erst anlegen, wenn Protokolle mit Beschlüssen ingestiert werden.

**Zitieren:**

- OKF-Fußnote mit Quellen-ID **plus Fundstelle**: `[^q-id]` im Text, Definition `[^q-id]: <Titel>, S. 12` bzw. `§ 3.2`. Damit bleibt OKF-Konformität (Label = `sources[].id`, W108), und die Stelle ist nachschlagbar. Zeilenbereiche wie bei atomicstrata nur, wenn Raw als Markdown vorliegt.
- Prüfung in zwei Stufen ab Tag 1: (a) deterministisch wie Astro-Han: Zahlen, Daten, Paragraphen-Nummern und wörtliche Zitate müssen im Raw-Text stehen (kleines grep-Skript); (b) LLM-Stichprobe „trägt die Stelle die Aussage?“ erst später, wie atomicstrata `eval`.
- Broken-Link-Lint und „Seite fehlt im Index“-Prüfung als Skript, nicht als Prompt. Standard-Markdown-Links (OKF lässt `[[wikilinks]]` nicht als Links gelten).

**Suche:**

- Ohne Suchmaschine starten: `index.md` + `grep`, mit der Astro-Han-Regel „Index und Volltextsuche, bevor ‚nicht vorhanden‘“.
- Hierarchische `index.md` je Verzeichnis von Anfang an (nvk, OKF), damit der Wurzelindex klein bleibt.
- Suchschicht (qmd o. ä.) einplanen, wenn ein Index nicht mehr in einem Lesevorgang passt; Faustwert aus den Berichten: einige hundert Seiten. Bei qmd ein mehrsprachiges Embedding-Modell wählen, da der Standard englisch-optimiert ist.

**Große Quellen:** Raw unverändert lassen, für lange Dokumente eine Quellseite je Kapitel/Abschnitt anlegen (eigene Konvention, kein erprobtes Vorbild), Hash je Raw-Datei im Log festhalten, damit geänderte Quellen erkannt werden.
