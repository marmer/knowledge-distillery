# Quartz 5: Plugins, die in diesem Wiki noch nicht im Einsatz sind: Recherche

Stand: 2026-12-10. Quellen: Quartz-Repo `jackyzha0/quartz` Tag v5.4.2 (flach geklont und gelesen: `quartz.config.default.yaml`, `quartz/cfg.ts`, `quartz/plugins/loader/config-extends.ts`, `docs/plugins/*.md`, `docs/configuration.md`), Repo-Liste der Organisation `quartz-community` über die GitHub-API (Abfrage 2026-12-10), README von `quartz-community/short-permalinks` (Stand `main`). Nicht geprüft: nichts gerendert, kein Build gelaufen; Aussagen stützen sich auf Konfigurations-, Quell- und Doku-Lage.

Diese Notiz baut auf `docs/research/quartz-darstellungen-und-arc42.md` auf (Mermaid über `@quartz-community/obsidian-flavored-markdown`, Callouts, Syntax-Highlighting; dort auch der Randbefund zu `analytics.provider: plausible` und `fontOrigin: googleFonts`). Wiederholt wird das hier nicht, sondern nur aufgegriffen, wo es um Plugins geht.

## 1. Ausgangslage: Was ist hier aktiv?

`wiki-ui/quartz.config.yaml` setzt `extends: default` und ändert nur `pageTitle`, `locale: de-DE`, `links.markdownLinkResolution: absolute` und die Optionen von `@quartz-community/note-properties`. Die Merge-Regeln von `extends` stehen in `quartz/plugins/loader/config-extends.ts` (Kommentar Zeilen 28–40): `configuration` wird rekursiv schlüsselweise gemergt, ein Plugin-Eintrag passt über den Paketnamen auf den Base-Eintrag, dabei werden `source`/`enabled`/`order` ersetzt und `options`/`layout` gemergt. Der Note-Properties-Eintrag im Projekt behält damit `order: 5` und das Default-Layout (`beforeBody`, Priority 15) bei; nur die Optionen werden ersetzt. (Code gelesen, im Build nicht nachvollzogen.)

**Im Default aktiv** (`quartz.config.default.yaml`, v5.4.2, `enabled: true`), also auch hier im Einsatz:

- Inhalt/Markdown: `created-modified-date`, `syntax-highlighting`, `github-flavored-markdown`, `obsidian-flavored-markdown`, `latex`, `alias-redirects`, `spacer`
- Navigation/Orientierung: `table-of-contents`, `explorer`, `graph`, `search`, `backlinks`, `breadcrumbs`, `page-title`, `article-title`, `content-meta`, `tag-page`, `folder-page`, `content-page`, `canvas-page`, `bases-page`, `unlisted-pages`
- Seite/Darstellung: `description`, `favicon`, `og-image`, `cname`, `darkmode`, `reader-mode`, `footer`, `note-properties` (Projektoptionen), `encrypted-pages`
- Eingebaut (keine Plugin-Einträge nötig): Linkauflösung (`configuration.links`; Doku `docs/plugins/CrawlLinks.md`: „Built-in link resolution"), Draft-Filter (`draft: true` wird nicht veröffentlicht, `docs/plugins/RemoveDrafts.md`), Content-Index mit Sitemap und RSS (`contentIndex.enableSiteMap/enableRSS: true`), SPA-Routing, Popover-Vorschauen, Fonts.

**Schon aktiv und zielrelevant:** `graph` und `backlinks` sind Default-Plugins. Der Graph zeigt Verlinkungen zwischen Wiki-Seiten (nicht die Komponentennetzwerke — die stehen laut `content/ziel.md` in Mermaid/C4-Textquellen); Backlinks zeigen je Seite, welche Seiten auf sie verlinken, was den Beleg-Kontext einer Quelle oder eines Begriffs stützt. `encrypted-pages` ist ebenfalls aktiv, wird aber voraussichtlich von niemandem genutzt (passwort-geschützte Seiten, Default-Optionen in `quartz.config.default.yaml` Zeilen 233–240).

**Im Default vorhanden, aber `enabled: false`** — das sind die Kandidaten dieser Notiz: `citations`, `ox-hugo`, `roam`, `@quartz-themes/core`, `explicit-publish`, `tag-list`, `comments`, `recent-notes`, `stacked-pages`.

## 2. Katalog: Nicht im Einsatz (Default deaktiviert oder gar nicht gelistet)

Recherchebasis ist die volle Repo-Liste der Organisation `quartz-community` (GitHub-API, 2026-12-10): neben den Default-Plugins gibt es dort wenige Zusatzrepos, die nicht ohnehin über `quartz.config.default.yaml` kommen.

| Plugin | Default aktiv hier? | Was es tut | Quelle |
|---|---|---|---|
| `@quartz-community/recent-notes` | nein (`enabled: false`) | Zeigt die zuletzt geänderten Seiten (nach `created-modified-date`, Default `modified`, also Git-Datum), neueste zuerst; Optionen `title`, `limit` (Default 3), `showTags`, `linkToMore` | `docs/plugins/RecentNotes.md` (v5.4.2) |
| `@quartz-community/citations` | nein | Academic Citations via BibTeX (`bibliography.bib`, CSL-Stil, Literaturverzeichnis am Seitenende) | `docs/plugins/Citations.md` |
| `@quartz-community/comments` | nein | Kommentar-Sektion je Seite via Giscus (GitHub Discussions); benötigt GitHub-Repo, `repoId`, `category` | `docs/plugins/Comments.md` |
| `@quartz-community/stacked-pages` | nein | Ordner-Reiter („stacked pages") neben dem Seiteninhalt; Tabs in `sessionStorage`, nicht in der URL; neu in v5 | `docs/plugins/StackedPages.md` |
| `@quartz-community/tag-list` | nein | Rendert die Frontmatter-Tags einer Seite als Link-Liste auf die Tag-Seiten; keine Optionen | `docs/plugins/TagList.md` |
| `@quartz-community/explicit-publish` | nein | Nur Seiten mit `publish: true` im Frontmatter werden veröffentlicht (Opt-in-Filter); zusammen mit `publishAssets: referenced` | `docs/plugins/ExplicitPublish.md` |
| `@quartz-community/ox-hugo` | nein | Kompatibilität für aus ox-hugo exportierte Org-mode-Dateien | `docs/plugins/OxHugoFlavoredMarkdown.md` |
| `@quartz-community/roam` | nein | Kompatibilität für Roam-Research-Exporte (Shortcodes, Highlight-Syntax) | `docs/plugins/RoamFlavoredMarkdown.md` |
| `@quartz-themes/core` | nein | Lädt beim Build ein Obsidian-Community-Theme und rechnet es für Quartz um; Theme-Download beim Build (Cache unter `.quartz-cache/`) | `docs/plugins/ThemesCore.md` |
| `@quartz-community/obsidian-plugin-excalidraw` | nicht gelistet | Rendert `.excalidraw`-Zeichnungen als interaktive SVG-Seiten (Pan/Zoom, Hell/Dunkel); neu in v5 | `docs/plugins/ObsidianPluginExcalidraw.md`, Repo `quartz-community/obsidian-plugin-excalidraw` |
| `@quartz-community/short-permalinks` | nicht gelistet | Jeder Notiz zusätzlich eine Kurz-URL `/s/<id>` (SHA-256 des Pfades, stabil über Builds), „Copy short link"-Button, `<link rel="shortlink">`; baut auf `alias-redirects` (hier aktiv), braucht Quartz 5.1+ | README `quartz-community/short-permalinks` (Stand `main`); im v5.4.2-Docs-Ordner ist keine Doku-Seite dafür vorhanden |
| `@quartz-community/obsidian-plugin-leaflet`, `.../obsidian-plugin-ttrpg-tools-maps` | nicht gelistet | Karten-Darstellungen (Obsidian-Leaflet bzw. TTRPG-Maps) | Repo-Beschreibungen der GitHub-API-Liste |
| `@quartz-community/hard-line-breaks` | nicht gelistet | Einzelne Zeilenumbrüche als `<br>`; **deprecated**, seit OFM 2.0 eingezogen | `docs/plugins/HardLineBreaks.md` |

Eingebaute Optionen, die wie Plugins wirken (aus `quartz/cfg.ts` und `docs/configuration.md`, v5.4.2):

| Option | Aktuell | Was sie kann | Quelle |
|---|---|---|---|
| `configuration.analytics` | `plausible` (Default, hier unverändert) | `null` schaltet Analytics ab; sonst Provider google, plausible (auch self-hosted via `host`), umami, goatcounter, posthog, matomo, vercel, rybbit u. a. | `docs/configuration.md` Zeilen 71–82, `quartz/cfg.ts` |
| `configuration.slugs.stripDiacritics` | aus (Default) | Entfernt Umlaute/Diakritika aus URLs (`/fuer-ueber` statt `/für-über`); schreibt Redirects von Alt-Adressen | `docs/configuration.md` |
| `configuration.theme.fontOrigin` | `googleFonts` + `cdnCaching: true` | `local`/`selfHosted` lädt keine Fonts von Google (Randbefund der alten Notiz, hier nur ergänzt) | `docs/configuration.md`, `quartz/plugins/builtins/fonts.ts` |
| `configuration.publishAssets` | `all` (Default) | `referenced` kopiert nur Dateien, die veröffentlichte Seiten einbetten | `docs/configuration.md` |
| `configuration.baseUrl` | `quartz.jzhao.xyz` (Default, hier **nicht** überschrieben!) | Basis für Sitemap/RSS und absolute Links | `quartz.config.default.yaml` Zeile 11 |

## 3. Bewertung gegen die Ziele dieser Instanz

Bezug: `content/ziel.md` (LLM-Wiki mit Beleg-Pflicht, arc42-Struktur, Bereiche quellen/fachbegriffe/komponenten/personen/prozesse/use-cases/arc42, Prüfkorb, Log- und Antwort-Seiten, Mermaid/C4 als Darstellungsstandard, personenbezogene Daten in `personen/`).

### Hoch relevant, geringe Kosten

- **`recent-notes`** passt genau auf den Kuratierungs-Workflow dieser Instanz: Das Wiki lebt von vielen kleinen Ingest-Runden (siehe `content/log.md`), und die Kuratierenden wollen schnell sehen, was sich seit der letzten Runde geändert hat. Das Plugin listet Seiten nach `modified`-Datum (Git-Historie via `created-modified-date`, dessen Default `defaultDateType: modified` ist). Aktivierung wäre ein Eintrag `- source: "@quartz-community/recent-notes"` + `enabled: true` im Projekt-Overlay; das Layout lässt sich steuern (z. B. als Einstieg auf der Startseite statt `afterBody`). Risiko: gering; die Liste zieht Seiten nach, die `unlisted-pages` versteckt — für Agenten-generierte Seiten ist das gewollt.

### Mittel relevant, Entscheidung nötig

- **`configuration.analytics`**: Der Default `plausible` schickt Seitenaufrufe an plausible.io (Managed-Dienst). Für ein Wiki mit personenbezogenen Daten (`personen/` mit Namen und Kontaktdaten, vgl. auch die offene Frage in `ziel.md`) und möglicherweise Intranet-Betrieb ist das zu entscheiden: `analytics: null` schaltet ab, alternativ ein self-hosted Provider (matomo, umami/goatcounter mit `host`). Das ist keine Plugin-Installation, sondern eine Overlay-Zeile; die Grundregel „externer Aufruf ohne Bedarf" spricht für `null`. (Die alte Notiz führte das nur als Randbefund auf; hier ist es eine offene Entscheidung.)
- **`short-permalinks`**: Deutsche Titel mit Umlauten erzeugen percent-kodierte URLs (`%C3%BC` …); das README nennt genau dieses Problem (dort am Beispiel nicht-lateinischer Namen). Kurze, stabile Links `/s/<id>` wären für Workshop-Teilen, QR-Codes und das Vorlesen von Links nützlich; `optIn: true` beschränkt es auf markierte Seiten. Aufwand: neuer Plugin-Eintrag; die Installation läuft wie bei allen Plugins über `npx quartz plugin install` im Docker-Build (Netz im Build erforderlich; ohne Version-Pin zieht es die Neueste — beim Hinzufügen pinnen). Benötigt `baseUrl` (hier aktuell der Quartz-Default `quartz.jzhao.xyz` — sowieso zu setzen, wenn geteilte Links existieren sollen).
- **`configuration.slugs.stripDiacritics`**: Kein Plugin, aber die eingebaute Antwort auf dasselbe Umlaut-URL-Problem, ohne zusätzliche Abhängigkeit. Kehrt den Default um und schreibt Redirects. Weniger Aufwand als `short-permalinks`, aber längere als `/s/<id>`-Links; beide schließen sich praktisch aus.

### Gering relevant

- **`tag-list`**: Die Inhalte nutzen bisher keine `tags:`-Frontmatter (grep über `content/`: keine Treffer); die Taxonomie läuft über `type`/`status`/`vertrauensstufe` (note-properties). Tag-Seiten sind als Default aktiv, aber leer. Erst sinnvoll, wenn Tags einführen (z. B. Themen-Marken über die Bereiche hinweg); dann wäre die Aktivierung eine Zeile.
- **`stacked-pages`**: Bequemlichkeit für langes Verfolgen mehrerer Seiten (Workshop-Durchsicht). Tabs liegen nur in `sessionStorage`, sind nicht teilbar; für ein Beleg-Wiki mit geteilten Links zweitrangig.
- **`obsidian-plugin-excalidraw`**: Technisch attraktiv für Architecture-Skizzen, aber es widerspricht der Grundregel aus `ziel.md` und der alten Notiz: Textquellen, diffbar, vom Agenten pflegbar. Excalidraw-Dateien sind JSON-Zeichnungen, kein Mermaid-Fence, und im Review kaum belegbar. Nur erwägen, wenn Whiteboard-artige Artefakte echtes Bedürfnis werden — und dann bewusst als eigener Dateityp neben Mermaid.
- **`@quartz-themes/core`**: Rein kosmetisch; holt beim Build ein Theme vom Netz (Cache nötig für Offline-Builds). Die bestehenden Default-Farben reichen; kein Anlass.
- **`explicit-publish`**: Würde für ein Intranet-Wiki mit `personen/`-Daten theoretisch eine Sicherheitsstufe sein (nur explizit markierte Seiten offen). Praktisches Bedenken: Ein Agent, der `publish: true` vergisst, veröffentlicht eine Seite **nicht** — stille Lücken sind in einem Beleg-Wiki gefährlicher als offene Seiten; der Veröffentlichungsmuss gehört ins Deployment (Wer bekommt die Seite?), nicht ins Frontmatter. Die bestehenden Mechanismen (`ignorePatterns`, `draft: true`, `unlisted-pages`) decken den Fall.

### Nicht passend

- **`comments` (Giscus)**: Giscus setzt GitHub Discussions voraus; dieses Repo lag zur Zeit der Recherche auf selbst gehostetem GitLab, nicht auf GitHub (inzwischen GitHub, die Entscheidung bleibt). Diskussion findet bereits über Pull Requests statt. Außerdem wäre ein externer GitHub-Dienst im Pfad von Seiten mit Personendaten.
- **`citations`**: BibTeX/Literaturverzeichnis ist ein fremdes Beleg-Modell. Dieses Wiki hat ein eigenes: `evidence`-Property + `quellen/`-Seiten + Fußnoten auf Fassungsstellen (siehe `ziel.md` und die Lint-Praxis im Log). Ein `bibliography.bib` parallel dazu wäre doppelte Wahrheit.
- **`ox-hugo`, `roam`**: Kompatibilität für Org-mode bzw. Roam-Exporte. Quellen hier sind Workshop-Protokolle und Kundendokumente, die der Agent zu Markdown verarbeitet; keine dieser Formate taucht auf.
- **`obsidian-plugin-leaflet`, `obsidian-plugin-ttrpg-tools-maps`**: Karten-Darstellungen für Geo- bzw. Spielinhalte; ohne Bezug.
- **`hard-line-breaks`**: Deprecated, durch OFM 2.0 ersetzt (`docs/plugins/HardLineBreaks.md`).

## 4. Priorisierte Empfehlung

Eigene Einschätzung, abgeleitet aus den obigen Belegen; keine Repo-Entscheidung.

**Jetzt machbar (Overlay-Zeilen, kein neuer Build-Mechanismus):**

1. **Analytics-Entscheidung**: `analytics: null` (für diese Instanz empfohlen: personenbezogene Daten, kein nachgewiesener Bedarf an Reichweiten-Messung) oder self-hosted Provider, falls Nutzungszahlen für den Review gebraucht werden.
2. **`recent-notes` aktivieren** — deckt den „Was hat sich seit der letzten Kuratierungsrunde geändert?"-Bedarf des Log-/Prüfkorb-Workflows; mit `limit` und ggf. `linkToMore` auf eine Übersichtsseite.
3. **`baseUrl` setzen** — der Default verweist auf `quartz.jzhao.xyz`; Sitemap/RSS (beide aktiv) und später geteilte Links brauchen die echte Adresse.

**Später, wenn ein konkreter Anlass kommt:**

4. **Umlaut-URLs**: zuerst `slugs.stripDiacritics` (eingebaut, keine neue Abhängigkeit); `short-permalinks` nur, wenn kurze teilbare Links (Workshops, QR) wirklich gebraucht werden — dann mit Version gepinnt.
5. **`tag-list`**, sobald Tags Einzug in die Frontmatter halten (aktuell: keine).

**Nicht nachziehen:** `comments`, `citations`, `ox-hugo`, `roam`, `leaflet`/TTRPG-Maps, `hard-line-breaks`; `explicit-publish` und `themes/core` nur bei geänderter Randlage (öffentliche Auslieferung bzw. Theme-Wunsch).

## 4a. Entscheidungen (2026-12-10, Kuratierende, Ticket #356)

- **Analytics:** aus (`analytics: null`). Begründung: personenbezogene Daten in `personen/`, kein nachgewiesener Messbedarf.
- **`baseUrl`:** `localhost:39080` — die Adresse, auf der die Oberfläche laut `wiki-ui/compose.yaml` läuft; ohne Protokoll, gemäß Quartz-Doku.
- **`recent-notes`:** aktiviert (Overlay-Eintrag mit `enabled: true`, Platzierung nach dem Seiteninhalt).
- **Umlaut-URLs:** zurückgestellt — „Sollte es damit Probleme geben, merke ich mir das." Weder `slugs.stripDiacritics` noch `short-permalinks`.
- **`tag-list`:** später, sobald Tags Einzug in die Frontmatter halten.
- **`encrypted-pages`:** Entscheidung steht aus (siehe Abschnitt 5).

Umsetzung in `wiki-ui/quartz.config.yaml` (Ticket #356 im früheren Tracker). Nach einer Config-Änderung den Container neu erzeugen: `docker compose -f wiki-ui/compose.yaml up --force-recreate` (siehe README).

## 5. Offene Fragen

- **Betriebsmodell der Oberfläche**: Intranet oder öffentlich? Davon hängen die Analytics- und Font-Frage (`fontOrigin: googleFonts` + `cdnCaching: true` rufen zur Bau-/Lintzeit Google Fonts auf — in der alten Notiz als Randbefund offen gelassen) unterschiedlich aus.
- **Netz im Docker-Build**: `npx quartz plugin install` im Dockerfile zieht Plugins von npm; für `short-permalinks` (nicht im Host-`package.json`) wäre das ein neuer Download beim Build. Ob der Build-Runner Netz hat, ist nicht geprüft.
- **Merge-Verhalten im echten Build**: Die Behauptung aus Abschnitt 1 (Note-Properties erbt Default-Layout/Order) steht im Code von `config-extends.ts`, wurde aber nicht durch einen Build belegt.
- **Tags**: Ob die Kuratierenden Tags (z. B. Quer-Bereichs-Marken) einführen wollen — davon hängt die Sinnhaftigkeit von `tag-list` ab. Zwischenstand 2026-12-10: zurückgestellt (siehe 4a).
- **`encrypted-pages`**: Default aktiv, aber vermutlich ungenutzt. Prüfen, ob es deaktiviert wird (Overlay-Eintrag `enabled: false`), sobald die Oberfläche produktiv genutzt wird — passwort-geschützte Seiten mit `static/encryptedContentIndex.json` sind für ein Beleg-Wiki ohne Bedarf eher Ballast. Entscheidung steht aus (siehe 4a).
- **Versionierung der Plugins**: Der Docker-Build klont Quartz auf v5.4.2, führt aber `npx quartz plugin install` aus; ob dabei die in `package.json` gepinnten Versionen der Community-Plugins installiert werden oder die neueren, ist im Dockerfile-Kontext nicht vollständig geprüft (alte Notiz: `npm ci` + `plugin install`).