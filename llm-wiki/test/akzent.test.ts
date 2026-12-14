// Akzentfarbe der Tabs (#404): Theme gewinnt, Ableitung aus dem Namen ist stabil, ungültige Werte fallen zurück,
// die Beschriftung bleibt lesbar, und nichts außer Hex-Werten gelangt in die Seite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { akzent, farbeAusName, kontrast, normalisiereHex } from "../src/akzent.ts";
import { portalSeite } from "../src/dienst/seite.ts";

const theme = (farbe: unknown) => ({ theme: { colors: { lightMode: { secondary: farbe } } } });

test("die Theme-Farbe aus oberflaeche.styling gewinnt (auch Kurzform, normalisiert)", () => {
  assert.equal(akzent("alpha", theme("#C0392B")).farbe, "#c0392b");
  assert.equal(akzent("alpha", theme("#f0a")).farbe, "#ff00aa");
});

test("ohne Theme ist die Farbe aus dem Namen stabil und je Name verschieden", () => {
  const a = akzent("alpha", {});
  assert.deepEqual(akzent("alpha", {}), a);
  assert.equal(farbeAusName("alpha"), farbeAusName("alpha"));
  assert.match(a.farbe, /^#[0-9a-f]{6}$/);
  assert.notEqual(farbeAusName("alpha"), farbeAusName("beta"));
  assert.equal(akzent("alpha", undefined).farbe, a.farbe);
});

test("ungültige Theme-Werte fallen auf die Namensfarbe zurück", () => {
  for (const schlecht of ["red", "#12", "#12345g", "rgb(1,2,3)", "#fff; background:url(x)", 42, null, {}, ""]) {
    assert.equal(akzent("alpha", theme(schlecht)).farbe, farbeAusName("alpha"), String(schlecht));
  }
  assert.equal(normalisiereHex("url(javascript:1)"), undefined);
  assert.equal(akzent("alpha", { theme: "x" }).farbe, farbeAusName("alpha"));
});

test("die Textfarbe hat für helle und dunkle Akzente lesbaren Kontrast", () => {
  for (const farbe of ["#ffffff", "#ffff00", "#f5e6a8", "#000000", "#1a237e", "#c0392b", "#777777", "#00ff00"]) {
    const a = akzent("x", theme(farbe));
    assert.ok(kontrast(a.farbe, a.text) >= 4.5, `${farbe} mit ${a.text}: ${kontrast(a.farbe, a.text)}`);
  }
  assert.equal(akzent("x", theme("#ffff00")).text, "#000000");
  assert.equal(akzent("x", theme("#1a237e")).text, "#ffffff");
  for (const name of ["a", "b", "c", "leitstand-sued", "brain-7", "zzz"]) {
    const a = akzent(name, {});
    assert.ok(kontrast(a.farbe, a.text) >= 4.5, name);
  }
});

test("die Seite trägt die Farbe an Seitenleiste und Fläche; unsichere Werte werden verworfen", () => {
  const html = portalSeite(
    [{ name: "alpha", titel: "Alpha", port: 39002, akzent: akzent("alpha", theme("#c0392b")) }],
    [],
    "t",
  );
  assert.match(html, /<li class="eintrag"[^>]*style="--akzent: #c0392b; --akzent-text: #ffffff"/);
  assert.match(html, /<section class="brain"[^>]*style="--akzent: #c0392b; --akzent-text: #ffffff"/);
  const boese = portalSeite(
    [{ name: "alpha", titel: "Alpha", port: 39002, akzent: { farbe: '#fff" onload="x', text: "red" } }],
    [],
    "t",
  );
  assert.doesNotMatch(boese, /onload/);
  assert.doesNotMatch(boese, /<li class="eintrag"[^>]*style=/);
});
