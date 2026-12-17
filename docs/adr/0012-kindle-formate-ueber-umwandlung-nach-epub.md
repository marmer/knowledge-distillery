# Kindle-Formate (MOBI, AZW3) über eine Umwandlung nach EPUB lesen (ergänzt ADR 0005)

Dieser ADR ergänzt ADR 0005 (Nachtrag „Abhängigkeiten je Adapter“: ein Adapter nutzt reines JavaScript, kein Systemwerkzeug im Image). Für MOBI und AZW3 gibt es kein brauchbares reines JavaScript, deshalb braucht der Adapter ein Hilfswerkzeug im Werkzeug-Image. ADR 0005 bleibt als Verlauf stehen.

## Kontext

Bücher liegen oft als MOBI oder AZW3 vor (Spec #136, Ticket #140). Der EPUB-Adapter liefert hierarchische Kapitelstellen und Metadaten; die Kindle-Formate sollen dieselben Stellen liefern, ohne dass Anwender etwas installieren. Die Fassung bleibt die unveränderte Originaldatei (ADR 0003); die Engine entfernt kein DRM.

## Entscheidung

1. **Umwandlung nach EPUB, Auszug durch den EPUB-Adapter.** Der Adapter `kindle.ts` (`.mobi`, `.azw3`) wandelt die Fassung in einem temporären Ordner um (er wird danach gelöscht) und reicht das EPUB an den EPUB-Adapter. Die Umwandlung liegt nie neben der Fassung; der Cache ist der Auszug selbst (`.brain/auszuege`, nicht versioniert, gilt je Fassung und Adapter-Version). Die Version des Kindle-Adapters enthält die des EPUB-Adapters, damit ein neuer EPUB-Adapter auch diese Auszüge neu erzeugt.
2. **Werkzeug: Python-Paket `mobi` (KindleUnpack).** Es läuft als eigener Prozess (`llm-wiki/src/auszug/adapter/kindle-zu-epub.py`) in einer eigenen venv unter `/opt/mobi` im Werkzeug-Image; alle Pakete sind exakt gepinnt (`mobi`, `loguru`, `standard-imghdr`). Der Python-Interpreter ist schon im Image (für ruff).
3. **DRM und kaputte Dateien:** `mobi` entpackt nur unverschlüsselte Bücher. Eine geschützte oder unlesbare Datei endet mit Exit-Code 3 und klarer Meldung; nichts wird angelegt.
4. **Rangfolge in Format-Paketen:** EPUB, AZW3, MOBI, PDF, DOCX.

## Considered Options

- **calibre (`ebook-convert`):** der Standard für Umwandlungen und sehr robust. Verworfen wegen der Größe: Das Debian-Paket zieht Qt, Python-Umgebung und viele Bibliotheken nach (gemessen: rund 1,3 GB mehr in einem frischen Debian-Slim-Image, das Werkzeug-Image hat heute rund 0,4 GB), dazu eine große Angriffsfläche für die Sicherheits-Scans (Trivy) und eine Umwandlung, die weit mehr kann, als der Auszug braucht (Layout, Stile, Bilder). Calibre dient nur zum Erzeugen der Test-Fixtures und gehört nicht ins Image.
- **Reiner Node-Parser für MOBI/AZW3:** kein gepflegtes Paket gefunden, das beide Formate samt Inhaltsverzeichnis liest; ein eigener Parser (PalmDOC-Kompression, INDX-Tabellen, KF8-Aufteilung) wäre mehr Code und Risiko als der Auszug rechtfertigt.
- **`mobi` (KindleUnpack):** rein Python, ohne native Erweiterungen, wenige Kilobytes bis wenige Megabyte, liest MOBI 6 und KF8/AZW3, erkennt Verschlüsselung und bricht dann ab. Gewählt.

## Consequences

- Das Werkzeug-Image wächst um eine kleine venv (wenige MB); nichts ist beim Anwender zu installieren. Trivy prüft die Python-Pakete mit; Pins halten den Stand reproduzierbar.
- Lizenz: `mobi` steht unter GPL-3.0. Die Engine (Apache-2.0) startet es nur als getrennten Prozess und verändert es nicht; es steht in `NOTICE`.
- Grenzen: Ein altes MOBI (MOBI 6) hat nur ein flaches Inhaltsverzeichnis (kein verschachteltes), AZW3 behält die Gliederung. Weitere Kindle-Endungen (`.azw`, `.kfx`) bleiben unlesbar; `.azw` ist meist DRM-geschützt und wird deshalb nicht angeboten.
- Der Adapter läuft nur im Werkzeug-Image (Pfad `/opt/mobi/bin/python`); fehlt das Werkzeug, meldet er das mit Exit-Code 3.
