// Quellenregister-Datenmodell (Spec #195, Ticket #196): optionale Felder ablage (Fassung) und locator (Quelle).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ablageDer,
  fassungZuDatei,
  istZulaessigerLocator,
  ladeRegister,
  quelleZuFassung,
  speichereRegister,
  type Fassung,
  type Register,
} from "../src/quellen/register.ts";
import { gibtEs, lies, neuesRepo } from "./hilfen.ts";

const BESTAND: Register = {
  quellen: [
    {
      id: "workshop",
      pfad: "raw/workshop.md",
      fassungen: [
        {
          pruefsumme: "abc123def456",
          datei: "raw/fassungen/workshop/abc123def456.md",
          erkannt: "2026-01-01T00:00:00Z",
        },
      ],
    },
  ],
};

test("register sollte ein Bestandsregister ohne ablage/locator unverändert wieder speichern und seine Fassungen als kopie behandeln", () => {
  const repo = neuesRepo({ "raw/quellenregister.json": JSON.stringify(BESTAND, null, 2) + "\n" });

  const register = ladeRegister(repo);
  speichereRegister(repo, register);

  assert.equal(lies(repo, "raw/quellenregister.json"), JSON.stringify(BESTAND, null, 2) + "\n");
  assert.equal(ablageDer(register.quellen[0].fassungen[0]), "kopie");
});

test("register sollte ablage und locator verlustfrei laden, speichern und erneut laden", () => {
  const repo = neuesRepo();
  const register: Register = {
    quellen: [
      {
        id: "buch",
        pfad: "extern:ablage/abc123def456",
        locator: "https://beispiel.tld/buch.pdf",
        fassungen: [
          {
            pruefsumme: "def456abc789",
            datei: "raw/fassungen/buch/def456abc789.pdf",
            erkannt: "2026-01-01T00:00:00Z",
            ablage: "referenz",
          },
          {
            pruefsumme: "fed321cba987",
            datei: "raw/fassungen/buch/fed321cba987.md",
            erkannt: "2026-02-01T00:00:00Z",
            ablage: "inhalt",
          },
        ],
      },
    ],
  };

  speichereRegister(repo, register);
  const geladen = ladeRegister(repo);

  assert.deepEqual(geladen, register);
  assert.equal(ablageDer(geladen.quellen[0].fassungen[0]), "referenz");
  assert.equal(ablageDer(geladen.quellen[0].fassungen[1]), "inhalt");
});

test("register sollte als locator nur URL, DOI, ISBN oder relativen Pfad ab Nextcloud-Root zulassen", () => {
  const zulaessig = [
    "https://beispiel.tld/buch.pdf",
    "http://beispiel.tld/buch",
    "doi:10.1000/xyz123",
    "10.1000/xyz123",
    "978-3-16-148410-0",
    "3-16-148410-X",
    "buecher/buch.pdf",
    "ordner/unterordner/datei.pdf",
  ];

  for (const locator of zulaessig) {
    assert.equal(istZulaessigerLocator(locator), true, `sollte zugelassen sein: ${locator}`);
  }
});

test("register sollte absolute lokale Pfade und Ausreißer nicht als locator zulassen", () => {
  const unzulaessig = [
    "/home/kurator/nextcloud/buch.pdf",
    "C:\\Users\\kurator\\buch.pdf",
    "\\\\server\\freigabe\\buch.pdf",
    "~/nextcloud/buch.pdf",
    "../ausserhalb/buch.pdf",
    "",
    "mailto:kurator@beispiel.tld",
  ];

  for (const locator of unzulaessig) {
    assert.equal(istZulaessigerLocator(locator), false, `sollte abgelehnt werden: ${locator}`);
  }
});

test("register sollte eine fassung über ihre quelle und über datei plus prüfsumme ihrer quelle zuordnen", () => {
  const fassung: Fassung = BESTAND.quellen[0].fassungen[0];
  const register: Register = { quellen: [BESTAND.quellen[0], { id: "leer", pfad: "raw/leer.md", fassungen: [] }] };

  assert.equal(quelleZuFassung(register, fassung), register.quellen[0]);
  assert.equal(quelleZuFassung(register, { ...fassung }), register.quellen[0]);
  assert.equal(
    quelleZuFassung(register, {
      pruefsumme: "unbekannt",
      datei: "raw/fassungen/x/unbekannt.md",
      erkannt: "2026-03-01T00:00:00Z",
    }),
    undefined,
  );
});

test("register sollte zu einer fassungs-datei quelle und fassung liefern und bei unbekannter datei undefined", () => {
  const register: Register = { quellen: [BESTAND.quellen[0], { id: "leer", pfad: "raw/leer.md", fassungen: [] }] };

  const gefunden = fassungZuDatei(register, "raw/fassungen/workshop/abc123def456.md");

  assert.equal(gefunden?.quelle, register.quellen[0]);
  assert.equal(gefunden?.fassung, BESTAND.quellen[0].fassungen[0]);
  assert.equal(fassungZuDatei(register, "raw/fassungen/leer/xyz.md"), undefined);
});

test("register sollte beim Speichern einen ungültigen locator als Ablehnung mit art und grund melden und nichts schreiben", () => {
  const repo = neuesRepo();
  const register: Register = {
    quellen: [
      { id: "geheime-quelle", pfad: "extern:ablage/abc123def456", locator: "/home/kurator/buch.pdf", fassungen: [] },
    ],
  };

  const ablehnung = speichereRegister(repo, register);

  assert.equal(ablehnung?.art, "ungueltiger-locator");
  assert.match(ablehnung?.grund ?? "", /locator.*geheime-quelle/);
  assert.equal(gibtEs(repo, "raw/quellenregister.json"), false);
});
