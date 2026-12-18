# Coding-Standards

Urteilsregeln für `llm-wiki/`, `brain-ui/` und `tests/`. Was Biome, `tsc` und `./brain stil` erzwingen, steht nicht hier.
`/code-review` prüft jedes Diff gegen diese Datei. Architekturentscheidungen stehen in `docs/adr/`, Fachbegriffe in `GLOSSARY.md`.

## Module

- **Tief.** Ein Modul bietet viel Verhalten hinter einer kleinen Schnittstelle. Der Deletion Test entscheidet: Verschwindet die Komplexität beim Löschen, war das Modul nur durchgereicht.
- **Befehle sind dünne Adapter.** `befehle/<name>.ts` parst Argumente, ruft ein Modul auf (`wiki/`, `auszug/`, `pruefen/`, `hinweise/`, …) und gibt dessen Ergebnis aus. Die Fachlogik liegt dahinter.
- **Ein Zugang pro Brain.** `oeffne()` in `brain.ts` kennt als einziger Ort Konfiguration und Format-Version (ADR 0007). Befehle und Module erhalten das fertige `Brain`.
- **Ein Seam braucht zwei Adapter.** Schnittstellen und Adapter-Schichten entstehen, sobald etwas variiert, wie bei `auszug/adapter` je Dateiformat.
- **Ausgabe am Rand.** Auf stdout und stderr schreiben und den Prozess beenden dürfen `cli.ts`, `befehle/` und der Dienst-Prozess in `dienst/`. Alle anderen Module geben Ergebnisse zurück. Braucht ein Modul Meldungen, nimmt es einen `melde`-Parameter (Muster: `autostartStand` in `dienst/autostart.ts`).
- **Wurzel als Parameter.** Funktionen, die Dateien eines Brains berühren, erhalten dessen Wurzel als Argument. `process.cwd()` und `BRAIN_WURZEL` liest nur `wurzel.ts`.

## Fehler

- Erwartbare Fehler (kaputte Quelle, falsches Format) sind Rückgabewerte mit maschinenlesbarer `art` und lesbarem `grund`, wie `Ablehnung` bei `oeffne()`.
- Exceptions bleiben Programmfehlern und dem Abbruch eines Befehls vorbehalten.

## Namen und Kommentare

- Bezeichner, Dateinamen und Flags sind deutsch und ASCII (`oeffne`, `abloesung.ts`, `--geaendert`). Technische Fremdwörter bleiben englisch (Seam, Adapter).
- Die Fehlervariable einer `catch`-Klausel heißt `fehler`, auch im `.catch((fehler) => …)`. Eine Sonar-Namensregel, die dafür einen anderen Namen verlangt, bleibt begründet ausgenommen (`sonar-project.properties`).
- Ein neuer Fachbegriff steht zuerst in `GLOSSARY.md`, dann im Code.
- Ein Kommentar nennt das Warum und verweist auf die ADR, wenn es eine gibt.

## Tests

Gilt für die Node-Tests in `llm-wiki/test/` und `brain-ui/`. Die Regeln zu Namen und Aufbau gelten für neue und geänderte Tests; der Bestand wird beim Anfassen angepasst.

- **Über die Schnittstelle.** Ein Test prüft ein Modul über dessen Schnittstelle. Interne Module bleiben ungemockt; muss ein Test daran vorbei, hat das Modul den falschen Zuschnitt.
- **Arrange, Act, Assert.** Ein Test besteht aus drei Blöcken in dieser Reihenfolge, getrennt durch je eine Leerzeile und ohne Kommentare. Ist ein Block in einem langen Test nicht erkennbar, darf ein Kommentar ihn benennen.
- **Ein Act.** Ein Test führt genau eine Aktion aus. Idempotenz- und Stabilitätstests dürfen sie wiederholen. Mehrere Asserts sind erlaubt, solange sie ein Verhalten beschreiben.
- **Name im Konjunktiv.** `<Subjekt> sollte <Verhalten>[, wenn|bei <Bedingung>]`, das Subjekt (Modul oder Befehl) steht vorn.
  Beispiel: `test("auszug sollte bei einer beschädigten docx einen klaren Befund liefern statt abzustürzen", …)`.
