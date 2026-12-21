// Zentrale Walk-Naht listeDateien (src/wurzel.ts): rekursive Liste mit Filterregel, Ausnahmen und Sortierung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { listeDateien } from "../src/wurzel.ts";
import { neuesRepo } from "./hilfen.ts";

test("listeDateien sollte Dateien rekursiv sortiert liefern und versteckte sowie Office-Sperrdateien auslassen", () => {
  const wurzel = neuesRepo({
    "raw/b.md": "",
    "raw/a.md": "",
    "raw/unter/c.md": "",
    "raw/.versteckt.md": "",
    "raw/unter/.versteckt2.md": "",
    "raw/~$sperre.md": "",
    "raw/unter/~$sperre2.docx": "",
  });

  const dateien = listeDateien(wurzel, "raw");

  assert.deepEqual(dateien, ["raw/a.md", "raw/b.md", "raw/unter/c.md"]);
});

test("listeDateien sollte bei eigener Ausnahme-Regel nur noch diese Regel anwenden", () => {
  const wurzel = neuesRepo({
    "raw/quelle.md": "",
    "raw/fassungen/quelle/abc123.md": "",
    "raw/unter/node_modules/x.js": "",
    "raw/.versteckt.md": "",
  });

  const dateien = listeDateien(wurzel, "raw", (name, pfad) => pfad === "raw/fassungen" || name === "node_modules");

  assert.deepEqual(dateien, ["raw/.versteckt.md", "raw/quelle.md"]);
});

test("listeDateien sollte Softlinks als Dateien listen, auch wenn sie auf Ordner zeigen", () => {
  const wurzel = neuesRepo({ "content/a.md": "Text.\n", "content/ordner/b.md": "Text.\n" });
  symlinkSync("ordner", join(wurzel, "content", "link"));

  const dateien = listeDateien(wurzel, "content");

  assert.deepEqual(dateien, ["content/a.md", "content/link", "content/ordner/b.md"]);
});

test("listeDateien sollte mit leerem Ordner die Wurzel selbst durchlaufen", () => {
  const wurzel = neuesRepo({ "content/a.md": "Text.\n" });

  const dateien = listeDateien(wurzel, "");

  assert.deepEqual(dateien, ["brain-konfig.json", "content/a.md"]);
});
