# Beispiel-Instanz „Leitstand Süd“

Eine vollständige, **rein erfundene** Brain-Wurzel: ein fiktiver Wasserversorger mit dem Altsystem „Leitstand Süd“. Nichts darin stammt aus echten Dokumenten. Sie zeigt, wie ein Brain im aktuellen Format 2 aussieht und wie man mit der Engine daran arbeitet.

## Was liegt wo

| Pfad | Inhalt |
|---|---|
| `brain-konfig.json` | Format-Version und Engine-Quelle (hier leer) |
| `content/ziel.md` | Ziel-Seite: Zweck, Perspektive, Bereiche, Anweisungen für den Ingest |
| `raw/` | synthetische Rohquellen, ihre Fassungen (`raw/fassungen/`), Quellen- und Markenregister |
| `content/quellen/` | je Quelle eine Quellenseite |
| `content/komponenten/`, `prozesse/`, `personen/` | ingestierte Fachseiten mit Belegen |
| `content/pruefkorb.md` | offene Widersprüche (W-1) und unbelegte Aussagen (U-1, U-2) |
| `content/retro/` | Beispiel-Retro eines Ingests |
| `content/log.md`, `protokoll/` | Protokolleinträge und das daraus erzeugte Log |
| `.agents/skills/`, `.claude/skills/` | Skill-Stubs (Quelle) und Softlinks darauf; die Anleitungen liefert die Engine (`./brain skill <name>`) |
| `SZENARIEN.md` | drei Nutzungsszenarien zum Nachspielen |
| `CHANGELOG.md`, `changelog-daten.json` | Changelog der Engine (neueste Änderungen oben), abgeleitet aus den gemergten Merge Requests; `aufbereiten` erzeugt ihn, `pruefen` meldet einen veralteten. Daten auffrischen im Engine-Repo: `node dev/changelog-holen.ts beispiele/leitstand-sued`, dann `aufbereiten` |

Bewusst eingebaute Problemfälle: ein Widerspruch zwischen zwei Quellen, zwei unbelegte Aussagen mit Marke, eine geänderte Fassung (Betriebshandbuch), ein großes Tabellenblatt (120 Zeilen), ein gescanntes PDF ohne Textebene, eine Dublette (`kopie-workshop-alpha.md`), Sonderzeichen („Müller & Söhne GmbH“) und eine verwaiste Seite (Archiv Nord).

## Befehle gegen die Beispiel-Instanz ausführen

Die Wurzel des Engine-Repos ist selbst kein Brain; die Beispiel-Instanz liegt in einem eigenen Ordner. Sie wird der Engine über `BRAIN_WURZEL` übergeben, ausgeführt wird im Engine-Repo:

```
BRAIN_WURZEL=beispiele/leitstand-sued ./brain pruefen
```

`./brain` hängt die Wurzel in den Container ein (Docker nötig), die Befehle laufen also gegen die Beispiel-Instanz statt gegen das Engine-Repo. Alle Befehle aus `./brain --help` funktionieren so. Nach dem Ändern von Seiten läuft immer `aufbereiten` (erzeugt Indizes, Log, Prüfkorb) und danach `pruefen`.

**Änderungen mit Vorsicht:** Die Instanz ist eingecheckt, und `pruefen` verlangt, dass belegte Fassungen versioniert sind. Wer die Szenarien nachspielt, arbeitet besser in einer Kopie:

```
cp -r beispiele/leitstand-sued /tmp/leitstand-sued
BRAIN_WURZEL=/tmp/leitstand-sued ./brain pruefen
```

Die Kopie ist kein Git-Repo; fürs Ausprobieren von `pruefen` auf neuen Seiten genügt `git init` darin und `git add -A && git commit`.

## Beziehung zu `anlegen`

`./brain anlegen <ziel>` erzeugt ein **leeres** Brain im aktuellen Format (Konfiguration, Gerüst, Stubs, Launcher, Vorlage-`AGENTS.md`). Die Beispiel-Instanz ist das ausgefüllte Gegenstück: dasselbe Format, aber mit Ziel, Quellen, Seiten, Protokollen und Retro. Sie wird nicht von `anlegen` erzeugt und nicht in neue Brains kopiert.

## Tests

`./brain test` prüft die Instanz (`llm-wiki/test/beispiel-instanz.test.ts`): `pruefen` ohne Befunde, Anleitung, mindestens drei Szenarien, Retro, und dass keine Datei einer echten Quelle des Engine-Repos entspricht. Die kleinen Fixtures für Randfälle (`llm-wiki/fixtures/`) sind davon getrennt.
