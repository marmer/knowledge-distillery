"""Lokaler Sicherheitsscan über ./brain sicherheit (ADR 0010, Nachtrag Ticket #32).

Die Naht liegt in dev/sicherheit.sh; ./brain sicherheit ruft sie auf dem Rechner auf (wie test --host).
Die CI ruft dieselbe Naht auf: der Job gitleaks (security.yml) über `geheimnisse`, der Job dateisystem
(image-scan.yml) über die Aktion trivy-scan mit `fs`. Gefälschte docker- und gitleaks-Binaries halten die
Aufrufe fest; echte Werkzeuge laufen nicht. Die Tests halten fest:
- fs ruft Trivy mit den Einstellungen der CI auf (Ausnahmedatei, Gate, ohne Docker-Socket);
- --sarif schreibt den Bericht vor dem Gate; ein Fund bricht mit 1 ab, ein Infrastrukturfehler mit 2;
- ohne erreichbares Docker bricht fs mit 3 ab;
- geheimnisse ruft gitleaks über die Historie mit den Optionen der CI auf und lädt das Binary nur mit
  geprüfter Prüfsumme;
- die Pins (Trivy-Digest, gitleaks-Version und -Prüfsumme) stehen an einer Stelle, und die CI-Aufrufe
  laufen über die Naht statt über eigene Schritte.
"""

from __future__ import annotations

import io
import os
import subprocess
import tarfile
from pathlib import Path

import yaml

from tests.support import ROOT

BRAIN = ROOT / "brain"
SKRIPT = ROOT / "dev" / "sicherheit.sh"
PINS = ROOT / "dev" / "sicherheit-pins.env"
SECURITY = ROOT / ".github" / "workflows" / "security.yml"
IMAGE_SCAN = ROOT / ".github" / "workflows" / "image-scan.yml"
TRIVY_AKTION = ROOT / ".github" / "actions" / "trivy-scan" / "action.yml"
ADR = ROOT / "docs" / "adr" / "0010-veroeffentlichung-und-gate-pipeline.md"

TRIVY_DIGEST = "ghcr.io/aquasecurity/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36"
GITLEAKS_VERSION = "8.30.1"
GITLEAKS_SHA256 = "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb"

# Gefälschter docker: protokolliert jeden Aufruf. Der SARIF-Lauf (--exit-code 0) schreibt seinen Bericht in den
# gemounteten Ausgabeordner oder scheitert mit FAKE_SARIF; der Gate-Lauf (--exit-code 1) endet mit FAKE_GATE.
FAKE_DOCKER = """#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
if [ "$1" = version ]; then exit 0; fi
ausgabe_dir=""
ausgabe_name=""
prev=""
for a in "$@"; do
  if [ "$prev" = "-v" ] && [[ "$a" == *:/ausgabe ]]; then ausgabe_dir="${a%:/ausgabe}"; fi
  if [ "$prev" = "--output" ]; then ausgabe_name="${a#/ausgabe/}"; fi
  prev="$a"
done
case "$*" in
  *"--format sarif"*)
    [ "${FAKE_SARIF:-ok}" = ok ] || exit 1
    echo '{"runs":[]}' > "$ausgabe_dir/$ausgabe_name"
    exit 0 ;;
esac
exit "${FAKE_GATE:-0}"
"""

FAKE_GITLEAKS = """#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
exit "${FAKE_GITLEAKS_EXIT:-0}"
"""


def _env(tmp_path: Path, **extra: str) -> dict[str, str]:
    env = {
        "PATH": os.environ["PATH"],
        "HOME": str(tmp_path / "home"),
        "BRAIN_KEINE_COMPLETION": "1",
        "BRAIN_DOCKER": str(tmp_path / "docker"),
        "BRAIN_SICHERHEIT_CACHE": str(tmp_path / "cache"),
        "FAKE_LOG": str(tmp_path / "aufrufe.log"),
    }
    env.update(extra)
    return env


def _fake(tmp_path: Path, name: str, inhalt: str) -> Path:
    pfad = tmp_path / name
    pfad.write_text(inhalt, encoding="utf-8")
    pfad.chmod(0o755)
    return pfad


def _aufrufe(tmp_path: Path) -> list[str]:
    log = tmp_path / "aufrufe.log"
    return log.read_text(encoding="utf-8").splitlines() if log.exists() else []


def _sicherheit(tmp_path: Path, *args: str, **extra: str) -> subprocess.CompletedProcess[str]:
    _fake(tmp_path, "docker", FAKE_DOCKER)
    return subprocess.run(
        [str(BRAIN), "sicherheit", *args],
        env=_env(tmp_path, **extra),
        capture_output=True,
        text=True,
        check=False,
    )


def test_sicherheit_ohne_teil_meldet_den_aufruf_mit_exit_2(tmp_path):
    r = _sicherheit(tmp_path)

    assert r.returncode == 2
    assert "fs" in r.stderr and "geheimnisse" in r.stderr


def test_fs_ruft_trivy_mit_den_einstellungen_der_ci_auf_ohne_docker_socket(tmp_path):
    r = _sicherheit(tmp_path, "fs")

    assert r.returncode == 0, r.stderr
    gate = next(z for z in _aufrufe(tmp_path) if "--exit-code 1" in z)
    assert TRIVY_DIGEST in gate
    assert " fs --scanners vuln,misconfig /src/. " in gate
    assert "--severity HIGH,CRITICAL" in gate
    assert "--ignore-unfixed" in gate
    assert "--ignorefile /src/.trivyignore.yaml" in gate
    assert "docker.sock" not in gate


def test_fs_schreibt_ohne_sarif_keine_datei_und_prueft_nur_die_tabelle(tmp_path):
    r = _sicherheit(tmp_path, "fs")

    assert r.returncode == 0, r.stderr
    aufrufe = _aufrufe(tmp_path)
    assert not any("--format sarif" in z for z in aufrufe)
    assert sum("--format table" in z for z in aufrufe) == 1


def test_fs_schreibt_mit_sarif_den_bericht_vor_dem_gate(tmp_path):
    sarif = tmp_path / "ausgabe" / "trivy-dateisystem.sarif"

    r = _sicherheit(tmp_path, "fs", "--sarif", str(sarif))

    assert r.returncode == 0, r.stderr
    assert sarif.is_file()
    laeufe = [z for z in _aufrufe(tmp_path) if z.startswith("run ")]
    assert "--format sarif" in laeufe[0]
    assert "--format table" in laeufe[1]


def test_fs_bricht_bei_einem_fund_mit_exit_1_ab_und_nennt_den_grund(tmp_path):
    r = _sicherheit(tmp_path, "fs", FAKE_GATE="1")

    assert r.returncode == 1
    assert "HIGH/CRITICAL" in r.stderr


def test_fs_meldet_einen_infrastrukturfehler_des_sarif_laufs_mit_exit_2(tmp_path):
    sarif = tmp_path / "ausgabe" / "trivy-dateisystem.sarif"

    r = _sicherheit(tmp_path, "fs", "--sarif", str(sarif), FAKE_SARIF="fehler")

    assert r.returncode == 2
    assert not sarif.exists()
    assert "Infrastrukturfehler" in r.stderr


def test_fs_bricht_ohne_erreichbares_docker_mit_exit_3_ab(tmp_path):
    r = subprocess.run(
        [str(BRAIN), "sicherheit", "fs"],
        env=_env(tmp_path, BRAIN_DOCKER=str(tmp_path / "gibt-es-nicht")),
        capture_output=True,
        text=True,
        check=False,
    )

    assert r.returncode == 3
    assert "Docker" in r.stderr


def _gitleaks_im_cache(tmp_path: Path) -> None:
    ordner = tmp_path / "cache" / f"gitleaks-{GITLEAKS_VERSION}"
    ordner.mkdir(parents=True)
    _fake(ordner, "gitleaks", FAKE_GITLEAKS)


def test_geheimnisse_lokal_scannt_remote_zweige_tags_und_head(tmp_path):
    _gitleaks_im_cache(tmp_path)

    r = subprocess.run(
        [str(BRAIN), "sicherheit", "geheimnisse"],
        env=_env(tmp_path),
        capture_output=True,
        text=True,
        check=False,
    )

    assert r.returncode == 0, r.stderr
    assert _aufrufe(tmp_path) == [
        "git --redact --no-banner --verbose --log-opts=--remotes --tags HEAD ."
    ]


def test_geheimnisse_in_der_ci_scannt_wie_bisher_alle_refs(tmp_path):
    _gitleaks_im_cache(tmp_path)

    r = subprocess.run(
        [str(BRAIN), "sicherheit", "geheimnisse"],
        env=_env(tmp_path, CI="true"),
        capture_output=True,
        text=True,
        check=False,
    )

    assert r.returncode == 0, r.stderr
    assert _aufrufe(tmp_path) == ["git --redact --no-banner --verbose ."]


def test_geheimnisse_reicht_einen_fund_als_exit_1_weiter(tmp_path):
    _gitleaks_im_cache(tmp_path)

    r = subprocess.run(
        [str(BRAIN), "sicherheit", "geheimnisse"],
        env=_env(tmp_path, FAKE_GITLEAKS_EXIT="1"),
        capture_output=True,
        text=True,
        check=False,
    )

    assert r.returncode == 1


def test_geheimnisse_laedt_gitleaks_nur_mit_passender_pruefsumme(tmp_path):
    tarball = tmp_path / "gitleaks.tar.gz"
    with tarfile.open(tarball, "w:gz") as tar:
        daten = b"#!/bin/sh\necho falsch\n"
        info = tarfile.TarInfo("gitleaks")
        info.size = len(daten)
        tar.addfile(info, io.BytesIO(daten))

    r = subprocess.run(
        [str(BRAIN), "sicherheit", "geheimnisse"],
        env=_env(tmp_path, BRAIN_SICHERHEIT_GITLEAKS_URL=tarball.as_uri()),
        capture_output=True,
        text=True,
        check=False,
    )

    assert r.returncode != 0
    assert "Prüfsumme" in r.stderr
    assert not (tmp_path / "cache" / f"gitleaks-{GITLEAKS_VERSION}" / "gitleaks").exists()


def test_pins_stehen_nur_in_der_pins_datei():
    pins = PINS.read_text(encoding="utf-8")

    assert TRIVY_DIGEST in pins
    assert f"GITLEAKS_VERSION={GITLEAKS_VERSION}" in pins
    assert GITLEAKS_SHA256 in pins
    for datei in (SKRIPT, SECURITY, IMAGE_SCAN, TRIVY_AKTION):
        text = datei.read_text(encoding="utf-8")
        assert "ghcr.io/aquasecurity/trivy@" not in text, f"Digest nur in {PINS.name}: {datei.name}"
        assert GITLEAKS_SHA256 not in text, f"Prüfsumme nur in {PINS.name}: {datei.name}"


def _schritte(datei: Path, job: str) -> list[dict]:
    return yaml.safe_load(datei.read_text(encoding="utf-8"))["jobs"][job]["steps"]


def test_ci_gitleaks_ruft_die_naht_statt_eigener_schritte():
    schritte = _schritte(SECURITY, "gitleaks")

    runs = [s.get("run", "") for s in schritte]
    assert any("./brain sicherheit geheimnisse" in r for r in runs)
    assert not any("curl" in r or "sha256sum" in r or "tar -xzf" in r for r in runs)


def test_ci_dateisystem_ruft_die_naht_und_keine_eigene_ausnahmepruefung():
    schritte = _schritte(IMAGE_SCAN, "dateisystem")

    assert not any("trivyignore-pruefen" in s.get("run", "") for s in schritte)
    assert any(s.get("uses") == "./.github/actions/trivy-scan" for s in schritte)


def test_trivy_aktion_fs_laeuft_ueber_die_naht():
    text = TRIVY_AKTION.read_text(encoding="utf-8")

    assert "./brain sicherheit fs" in text
    assert "--severity HIGH,CRITICAL" not in text


def test_adr_nennt_die_ausnahme_von_entscheidung_5_mit_begruendung():
    text = ADR.read_text(encoding="utf-8")

    assert "Nachtrag (Ticket #32)" in text
    assert "Spec #20" in text
    assert "Entscheidung 5" in text
