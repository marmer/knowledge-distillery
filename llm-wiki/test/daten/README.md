# Test-Daten

`beispiel.mobi` und `beispiel.azw3` sind synthetisch: Sie entstanden mit calibre (`ebook-convert`, Version 8.5.0) aus dem
EPUB `BEISPIEL_EPUB` in `kindle.test.ts` (gebaut mit `epub()` aus `test/epub.ts`, Metadaten Titel „Beispielbuch“,
Autor „Erika Muster“, Sprache `de`) und liegen unverändert im Repo. Calibre selbst gehört nicht ins Werkzeug-Image
(ADR 0012); zum Neuerzeugen reicht ein Wegwerf-Container mit calibre. Echte Bücher gehören nie hierher.
