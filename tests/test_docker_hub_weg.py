"""Docker-Hub-Weg der Jobs (Ticket #95, Spec #20, ADR 0010).

Die Auswahl steht in `.github/actions/docker-hub-weg/waehle-weg.sh` und wird hier mit einem gefälschten
`docker` durchgespielt: Probe-Pulls gegen Docker Hub (mit und ohne Anmeldung des Runners) und gegen den
Spiegel mirror.gcr.io. Die Tests halten fest:
- Reihenfolge: 1. Anmeldung des Runners, 2. Spiegel, 3. docker logout und anonym;
- ein Ersatzweg gibt eine Warnung mit Grund aus (kein stilles Grün);
- die Schalter (ERZWUNGEN=mirror|logout) überspringen die vorigen Wege, prüfen den gewählten aber;
- die Ausgaben für Buildx (Spiegel als Builder-Image und buildkitd-Konfiguration) stimmen und QEMU ist
  nicht mehr dabei (ADR 0010, Nachtrag Ticket #86).
"""

from __future__ import annotations

import os
import subprocess
from dataclasses import dataclass
from pathlib import Path

import pytest
import tomllib
import yaml

from tests.support import ROOT

AKTION = ROOT / ".github" / "actions" / "docker-hub-weg"
SKRIPT = AKTION / "waehle-weg.sh"
BUILDKITD_SPIEGEL = AKTION / "buildkitd-spiegel.toml"
ACTION_YML = AKTION / "action.yml"
PUBLISH = ROOT / ".github" / "workflows" / "publish.yml"

HUB_PROBE = "docker.io/library/alpine@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2"
SPIEGEL_PROBE = "mirror.gcr.io/library/alpine@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2"
SPIEGEL_BUILDKIT = "mirror.gcr.io/moby/buildkit@sha256:806a47f64ca083ba5729962932a9a5221cce2caf09948e20e671161835091f0c"

# Gefälschter docker: protokolliert jeden Aufruf; Pulls gelingen oder scheitern je nach Umgebungsvariable.
# Docker Hub hat zwei Zustände (mit Anmeldung des Runners, nach docker logout); der Spiegel hat einen.
FAKE_DOCKER = """#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
case "$1" in
  logout)
    touch "$FAKE_STATE"
    exit 0 ;;
  pull)
    ref="${!#}"
    case "$ref" in
      mirror.gcr.io/*)
        [ "$FAKE_SPIEGEL" = ok ] && exit 0
        echo "Error response from daemon: mirror.gcr.io nicht erreichbar" >&2
        exit 1 ;;
      docker.io/*)
        if [ -e "$FAKE_STATE" ]; then ergebnis="$FAKE_HUB_OHNE"; else ergebnis="$FAKE_HUB"; fi
        [ "$ergebnis" = ok ] && exit 0
        echo "Error response from daemon: Head \\"https://registry-1.docker.io/v2/\\": unauthorized: incorrect username or password ${FAKE_ZUSATZ:-}" >&2
        exit 1 ;;
    esac ;;
esac
exit 0
"""


@dataclass
class Lauf:
    returncode: int
    stdout: str
    stderr: str
    aufrufe: list[str]
    ausgaben: dict[str, str]


def _lauf(
    tmp_path: Path,
    *,
    erzwungen: str = "",
    hub: str = "ok",
    spiegel: str = "ok",
    hub_ohne_anmeldung: str = "ok",
    zusatz: str = "",
) -> Lauf:
    docker = tmp_path / "docker"
    docker.write_text(FAKE_DOCKER, encoding="utf-8")
    docker.chmod(0o755)
    log = tmp_path / "aufrufe.log"
    ausgabe = tmp_path / "github-output"
    env = {
        "PATH": os.environ["PATH"],
        "DOCKER": str(docker),
        "ERZWUNGEN": erzwungen,
        "GITHUB_OUTPUT": str(ausgabe),
        "FAKE_LOG": str(log),
        "FAKE_STATE": str(tmp_path / "abgemeldet"),
        "FAKE_HUB": hub,
        "FAKE_SPIEGEL": spiegel,
        "FAKE_HUB_OHNE": hub_ohne_anmeldung,
        "FAKE_ZUSATZ": zusatz,
    }
    r = subprocess.run(["bash", str(SKRIPT)], env=env, capture_output=True, text=True, check=False)
    aufrufe = log.read_text(encoding="utf-8").splitlines() if log.exists() else []
    ausgaben = {}
    if ausgabe.exists():
        for zeile in ausgabe.read_text(encoding="utf-8").splitlines():
            schluessel, _, wert = zeile.partition("=")
            ausgaben[schluessel] = wert
    return Lauf(r.returncode, r.stdout, r.stderr, aufrufe, ausgaben)


def test_nimmt_die_anmeldung_des_runners_wenn_sie_zieht(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path)

    assert lauf.returncode == 0, lauf.stderr
    assert lauf.ausgaben["weg"] == "runner"
    assert "logout" not in lauf.aufrufe
    assert "::warning::" not in lauf.stdout
    assert "::notice::Docker-Hub-Weg: runner" in lauf.stdout


def test_automatisch_ist_dasselbe_wie_kein_schalter(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, erzwungen="automatisch")

    assert lauf.ausgaben["weg"] == "runner"


def test_weicht_auf_den_spiegel_aus_und_warnt_mit_grund(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, hub="fehler")

    assert lauf.returncode == 0, lauf.stderr
    assert lauf.ausgaben["weg"] == "mirror"
    assert "logout" not in lauf.aufrufe, "der Spiegel braucht keine Abmeldung"
    warnung = next(z for z in lauf.stdout.splitlines() if z.startswith("::warning::"))
    assert "incorrect username or password" in warnung


def test_meldet_sich_erst_ab_wenn_auch_der_spiegel_nicht_zieht(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, hub="fehler", spiegel="fehler", hub_ohne_anmeldung="ok")

    assert lauf.returncode == 0, lauf.stderr
    assert lauf.ausgaben["weg"] == "logout"
    reihenfolge = lauf.aufrufe
    erster_hub = reihenfolge.index(f"pull --quiet {HUB_PROBE}")
    spiegel = reihenfolge.index(f"pull --quiet {SPIEGEL_PROBE}")
    abmeldung = reihenfolge.index("logout")
    danach_anonym = reihenfolge.index(f"pull --quiet {HUB_PROBE}", abmeldung)
    assert erster_hub < spiegel < abmeldung < danach_anonym
    assert "::warning::" in lauf.stdout


def test_bricht_ab_wenn_kein_weg_zieht(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, hub="fehler", spiegel="fehler", hub_ohne_anmeldung="fehler")

    assert lauf.returncode != 0
    assert "weg" not in lauf.ausgaben
    assert "::error::" in lauf.stderr


def test_erzwungener_spiegel_wird_geprueft_und_gewarnt(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, erzwungen="mirror", hub="ok")

    assert lauf.returncode == 0, lauf.stderr
    assert lauf.ausgaben["weg"] == "mirror"
    assert not any(a.startswith(f"pull --quiet {HUB_PROBE}") for a in lauf.aufrufe), (
        "Docker Hub wird übersprungen"
    )
    assert "logout" not in lauf.aufrufe
    warnung = next(z for z in lauf.stdout.splitlines() if z.startswith("::warning::"))
    assert "erzwungen" in warnung


def test_erzwungener_spiegel_ohne_erreichbaren_spiegel_bricht_ab(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, erzwungen="mirror", spiegel="fehler")

    assert lauf.returncode != 0
    assert "weg" not in lauf.ausgaben
    assert "::error::" in lauf.stderr


def test_erzwungene_abmeldung_zieht_anonym_und_warnt(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, erzwungen="logout", hub="fehler", hub_ohne_anmeldung="ok")

    assert lauf.returncode == 0, lauf.stderr
    assert lauf.ausgaben["weg"] == "logout"
    assert lauf.aufrufe[0] == "logout", "die Abmeldung geht dem Probe-Pull voraus"
    assert not any(a.startswith(f"pull --quiet {SPIEGEL_PROBE}") for a in lauf.aufrufe)
    warnung = next(z for z in lauf.stdout.splitlines() if z.startswith("::warning::"))
    assert "erzwungen" in warnung


def test_erzwungene_abmeldung_ohne_anonymen_zug_bricht_ab(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, erzwungen="logout", hub_ohne_anmeldung="fehler")

    assert lauf.returncode != 0
    assert "weg" not in lauf.ausgaben


def test_unbekannter_schalter_bricht_ab(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, erzwungen="runner")

    assert lauf.returncode != 0
    assert lauf.aufrufe == [], "vor einem unbekannten Schalter wird nichts gezogen"
    assert "::error::" in lauf.stderr


def test_schalter_mit_steuerzeichen_schleust_keinen_workflow_befehl_ein(tmp_path: Path) -> None:
    # Ticket #164: Der Schalterwert kommt aus einer Eingabe; Zeilenumbruch und "::" dürfen keinen Befehl einschleusen.
    lauf = _lauf(tmp_path, erzwungen="x\n::set-output name=weg::runner")

    assert lauf.returncode != 0
    assert lauf.aufrufe == []
    zeilen = lauf.stderr.splitlines()
    assert len(zeilen) == 1, lauf.stderr
    assert zeilen[0].startswith("::error::Unbekannter Schalter ERZWUNGEN=")


@pytest.mark.parametrize(
    ("erzwungen", "hub", "spiegel", "weg", "buildkit"),
    [
        ("", "ok", "ok", "runner", ""),
        ("", "fehler", "ok", "mirror", f"image={SPIEGEL_BUILDKIT}"),
        ("mirror", "ok", "ok", "mirror", f"image={SPIEGEL_BUILDKIT}"),
    ],
)
def test_ausgaben_fuer_buildx_folgen_dem_weg(
    tmp_path: Path, erzwungen: str, hub: str, spiegel: str, weg: str, buildkit: str
) -> None:
    lauf = _lauf(tmp_path, erzwungen=erzwungen, hub=hub, spiegel=spiegel)

    assert lauf.returncode == 0, lauf.stderr
    assert lauf.ausgaben["weg"] == weg
    assert lauf.ausgaben["buildkit_opts"] == buildkit


def test_keine_qemu_ausgabe_mehr_seit_die_veroeffentlichung_nur_amd64_baut() -> None:
    # ADR 0010, Nachtrag Ticket #86: QEMU (binfmt-Image) war nur für den arm64-Build der Veröffentlichung nötig.
    assert "qemu_image" not in ACTION_YML.read_text(encoding="utf-8")
    assert "qemu" not in SKRIPT.read_text(encoding="utf-8").lower()


def test_die_probe_zieht_nur_digest_gepinnte_referenzen(tmp_path: Path) -> None:
    lauf = _lauf(tmp_path, hub="fehler", spiegel="fehler", hub_ohne_anmeldung="ok")

    pulls = [a for a in lauf.aufrufe if a.startswith("pull ")]
    assert pulls and all("@sha256:" in a for a in pulls), pulls


def test_fehlertext_des_docker_befehls_kann_keine_workflow_befehle_einschleusen(
    tmp_path: Path,
) -> None:
    lauf = _lauf(tmp_path, hub="fehler", zusatz="::set-output name=weg::evil")

    assert "::set-output" not in lauf.stdout
    assert "::set-output" not in lauf.stderr
    assert lauf.ausgaben["weg"] == "mirror"


def test_buildkitd_konfiguration_spiegelt_docker_hub_ueber_mirror_gcr() -> None:
    daten = tomllib.loads(BUILDKITD_SPIEGEL.read_text(encoding="utf-8"))

    assert daten == {"registry": {"docker.io": {"mirrors": ["mirror.gcr.io"]}}}


def test_aktion_richtet_buildx_einmal_nach_dem_gewaehlten_weg_ein() -> None:
    aktion = yaml.safe_load(ACTION_YML.read_text(encoding="utf-8"))
    schritte = aktion["runs"]["steps"]

    assert aktion["runs"]["using"] == "composite"
    assert schritte[0]["id"] == "weg"
    buildx = [s for s in schritte if "setup-buildx-action" in s.get("uses", "")]
    assert len(buildx) == 1
    assert (
        buildx[0]["uses"] == "docker/setup-buildx-action@f87e5991a6d7451dcb8d9637bfbc97413f497069"
    )
    assert "steps.weg.outputs.buildkit_opts" in buildx[0]["with"]["driver-opts"]
    assert "steps.weg.outputs.weg" in buildx[0]["with"]["buildkitd-config"]


def test_aktion_wertet_eingaben_nur_ueber_die_umgebung_aus() -> None:
    # Keine Skript-Injektion: ${{ ... }} steht nur in env- und with-Werten, nie im run-Text.
    aktion = yaml.safe_load(ACTION_YML.read_text(encoding="utf-8"))
    for schritt in aktion["runs"]["steps"]:
        if "run" in schritt:
            assert "${{" not in schritt["run"], schritt["name"]


def test_aktion_braucht_keine_geheimnisse_und_keine_eigenen_rechte() -> None:
    text = ACTION_YML.read_text(encoding="utf-8") + SKRIPT.read_text(encoding="utf-8")

    assert "secrets." not in text
    assert "GITHUB_TOKEN" not in text


def test_publish_bietet_den_schalter_per_workflow_dispatch() -> None:
    werkstatt = yaml.safe_load(PUBLISH.read_text(encoding="utf-8"))
    trigger = werkstatt.get("on") or werkstatt.get(True)
    eingabe = trigger["workflow_dispatch"]["inputs"]["erzwungen"]

    assert eingabe["type"] == "choice"
    assert eingabe["default"] == "automatisch"
    assert eingabe["options"] == ["automatisch", "mirror", "logout"]
