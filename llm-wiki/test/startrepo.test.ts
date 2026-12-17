// Git auf dem Rechner (src/startrepo.ts): BRAIN_GIT meldet es dem Werkzeug; ohne Meldung zählt das lokale git.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gitVorhanden } from "../src/startrepo.ts";

function mitUmgebung(aenderungen: Record<string, string | undefined>, pruefe: () => void): void {
  const bisher = { BRAIN_GIT: process.env.BRAIN_GIT, PATH: process.env.PATH };
  for (const [name, wert] of Object.entries(aenderungen)) {
    if (wert === undefined) delete process.env[name];
    else process.env[name] = wert;
  }
  try {
    pruefe();
  } finally {
    for (const [name, wert] of Object.entries(bisher)) {
      if (wert === undefined) delete process.env[name];
      else process.env[name] = wert;
    }
  }
}

test("gitVorhanden sollte ohne Meldung und ohne git im PATH false liefern", () => {
  mitUmgebung({ BRAIN_GIT: undefined, PATH: "/nicht-vorhanden" }, () => {
    assert.equal(gitVorhanden(), false);
  });
});

test("gitVorhanden sollte mit BRAIN_GIT=ja true liefern, auch ohne git im PATH", () => {
  mitUmgebung({ BRAIN_GIT: "ja", PATH: "/nicht-vorhanden" }, () => {
    assert.equal(gitVorhanden(), true);
  });
});
