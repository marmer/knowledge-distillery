"""dev/brain-isoliert.sh: ./brain mit temporärem HOME, Registry- und Docker-Vergleich vor und nach dem Lauf.

Alles synthetisch: ein ./brain-Stub im Temp-Ordner, ein docker-Stub, eine Registry-Datei im Temp-Ordner
(über BRAIN_ISOLIERT_REGISTRY). Die echte Registry und der echte Docker-Stand werden nie gelesen.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

from tests.support import ROOT

SKRIPT = ROOT / "dev" / "brain-isoliert.sh"

# Protokolliert Umgebung und Argumente; ändert auf Wunsch Registry oder Docker-Stand (wie ein echter Lauf es könnte).
BRAIN_FAKE = """#!/usr/bin/env bash
{
  echo "HOME=$HOME"
  echo "KEINE_COMPLETION=${BRAIN_KEINE_COMPLETION:-}"
  echo "DOCKER_CONFIG=${DOCKER_CONFIG:-}"
  echo "XDG_CONFIG_HOME=${XDG_CONFIG_HOME:-}"
  echo "ARGS=$*"
} >> "$FAKE_LOG"
[ -z "${FAKE_REG_AENDERN:-}" ] || echo "neu" >> "$BRAIN_ISOLIERT_REGISTRY"
case "${FAKE_DOCKER_MODUS:-}" in
  neu) echo "c3 naughty-neu running" >> "$FAKE_DOCKER_STAND" ;;
  zustand) sed -i -e "s/ ${FAKE_DOCKER_ZIEL} exited/ ${FAKE_DOCKER_ZIEL} running/" "$FAKE_DOCKER_STAND" ;;
  weg) sed -i -e "/ ${FAKE_DOCKER_ZIEL} /d" "$FAKE_DOCKER_STAND" ;;
esac
exit "${FAKE_RC:-0}"
"""

# Gefälschter docker: gibt nur den Stand aus, den der Test vorgibt.
DOCKER_FAKE = """#!/usr/bin/env bash
[ "$1" = ps ] || exit 9
cat "$FAKE_DOCKER_STAND"
"""

GEHEIM = "GEHEIM-REGISTRY-INHALT"


def _fake(pfad: Path, inhalt: str) -> None:
    pfad.write_text(inhalt, encoding="utf-8")
    pfad.chmod(0o755)


def _lauf(
    tmp: Path,
    *args: str,
    rc: int = 0,
    reg_aendern: bool = False,
    docker_modus: str = "",
    docker_ziel: str = "brain-portal-portal-1",
    geschuetzt: str | None = None,
    docker_da: bool = True,
    home_docker: bool = False,
    registry_inhalt: str | None = GEHEIM,
    ohne_brain: bool = False,
) -> subprocess.CompletedProcess[str]:
    projekt = tmp / "projekt"
    projekt.mkdir(exist_ok=True)
    if not ohne_brain:
        _fake(projekt / "brain", BRAIN_FAKE)

    home = tmp / "home"
    home.mkdir(exist_ok=True)
    if home_docker:
        (home / ".docker").mkdir()

    registry = tmp / "registry.json"
    if registry_inhalt is not None:
        registry.write_text(registry_inhalt, encoding="utf-8")

    stand = tmp / "docker-stand.txt"
    stand.write_text("c1 brain-portal-portal-1 exited\nc2 egon-egon-1 exited\n", encoding="utf-8")

    bin_ = tmp / "bin"
    bin_.mkdir(exist_ok=True)
    _fake(bin_ / "docker", DOCKER_FAKE)

    env = {
        "PATH": "/usr/bin:/bin",
        "HOME": str(home),
        "FAKE_LOG": str(tmp / "brain.log"),
        "FAKE_RC": str(rc),
        "FAKE_DOCKER_STAND": str(stand),
        "BRAIN_ISOLIERT_REGISTRY": str(registry),
        "BRAIN_ISOLIERT_DOCKER": str(bin_ / "docker") if docker_da else "/gibt/es/nicht",
    }
    if reg_aendern:
        env["FAKE_REG_AENDERN"] = "1"
    if docker_modus:
        env["FAKE_DOCKER_MODUS"] = docker_modus
        env["FAKE_DOCKER_ZIEL"] = docker_ziel
    if geschuetzt is not None:
        env["BRAIN_ISOLIERT_GESCHUETZT"] = geschuetzt
    return subprocess.run(
        ["bash", str(SKRIPT), *args],
        cwd=projekt,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def _brain_protokoll(tmp: Path) -> dict[str, str]:
    zeilen = (tmp / "brain.log").read_text(encoding="utf-8").splitlines()
    return dict(zeile.split("=", 1) for zeile in zeilen)


def test_brain_laeuft_mit_temporaerem_home_ohne_completion_und_der_ordner_verschwindet(tmp_path):
    r = _lauf(tmp_path, "test", "--host")

    assert r.returncode == 0, r.stderr
    protokoll = _brain_protokoll(tmp_path)
    assert protokoll["ARGS"] == "test --host"
    assert protokoll["KEINE_COMPLETION"] == "1"
    assert protokoll["HOME"] != str(tmp_path / "home")
    assert protokoll["XDG_CONFIG_HOME"] == ""
    assert not Path(protokoll["HOME"]).exists()


def test_docker_config_zeigt_auf_das_echte_docker_verzeichnis_wenn_vorhanden(tmp_path):
    _lauf(tmp_path, "test", home_docker=True)

    assert _brain_protokoll(tmp_path)["DOCKER_CONFIG"] == str(tmp_path / "home" / ".docker")


def test_docker_config_bleibt_ungesetzt_ohne_docker_verzeichnis(tmp_path):
    _lauf(tmp_path, "test")

    assert _brain_protokoll(tmp_path)["DOCKER_CONFIG"] == ""


def test_exitcode_von_brain_bleibt_erhalten_und_der_ordner_wird_trotzdem_geloescht(tmp_path):
    r = _lauf(tmp_path, "test", rc=3)

    assert r.returncode == 3
    assert not Path(_brain_protokoll(tmp_path)["HOME"]).exists()


def test_registry_aenderung_bricht_mit_exit_4_ab_ohne_inhalte_auszugeben(tmp_path):
    r = _lauf(tmp_path, "test", reg_aendern=True)

    assert r.returncode == 4
    assert "Isolation verletzt" in r.stderr
    assert GEHEIM not in r.stdout + r.stderr


def test_registry_die_erst_entsteht_gilt_als_aenderung(tmp_path):
    r = _lauf(tmp_path, "test", reg_aendern=True, registry_inhalt=None)

    assert r.returncode == 4


def test_neuer_container_waehrend_des_laufs_ist_keine_abweichung(tmp_path):
    r = _lauf(tmp_path, "test", docker_modus="neu")

    assert r.returncode == 0, r.stderr


def test_geschuetzter_container_wechselt_zustand_bricht_mit_exit_4_ab(tmp_path):
    r = _lauf(tmp_path, "test", docker_modus="zustand", docker_ziel="brain-portal-portal-1")

    assert r.returncode == 4
    assert "Isolation verletzt" in r.stderr


def test_geschuetzter_container_verschwindet_bricht_mit_exit_4_ab(tmp_path):
    r = _lauf(tmp_path, "test", docker_modus="weg", docker_ziel="brain-portal-portal-1")

    assert r.returncode == 4
    assert "Isolation verletzt" in r.stderr


def test_fremder_container_verschwindet_ist_keine_abweichung(tmp_path):
    r = _lauf(tmp_path, "test", docker_modus="weg", docker_ziel="egon-egon-1")

    assert r.returncode == 0, r.stderr


def test_fremder_container_wechselt_zustand_ist_keine_abweichung(tmp_path):
    r = _lauf(tmp_path, "test", docker_modus="zustand", docker_ziel="egon-egon-1")

    assert r.returncode == 0, r.stderr


def test_schutzmuster_laesst_sich_per_umgebung_ueberschreiben(tmp_path):
    r = _lauf(tmp_path, "test", docker_modus="weg", docker_ziel="egon-egon-1", geschuetzt="egon")

    assert r.returncode == 4
    assert "Isolation verletzt" in r.stderr


def test_fehlendes_docker_laeuft_ohne_vergleich_des_docker_stands_durch(tmp_path):
    r = _lauf(tmp_path, "test", docker_da=False)

    assert r.returncode == 0, r.stderr


def test_registry_wird_nur_gelesen_und_bleibt_unveraendert(tmp_path):
    r = _lauf(tmp_path, "test")

    assert r.returncode == 0, r.stderr
    assert (tmp_path / "registry.json").read_text(encoding="utf-8") == GEHEIM


def test_portargumente_39000_bis_39002_werden_abgelehnt_ohne_brain_lauf(tmp_path):
    r = _lauf(tmp_path, "start", "--port", "39001")

    assert r.returncode == 2
    assert "39000" in r.stderr
    assert not (tmp_path / "brain.log").exists()


def test_ohne_argumente_meldet_den_aufruf_mit_exit_2(tmp_path):
    r = _lauf(tmp_path)

    assert r.returncode == 2
    assert "Aufruf" in r.stderr


def test_ohne_brain_im_ordner_meldet_exit_2(tmp_path):
    r = _lauf(tmp_path, "test", ohne_brain=True)

    assert r.returncode == 2
    assert "./brain" in r.stderr
