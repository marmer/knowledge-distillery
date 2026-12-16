"""Host-venv von `./brain test --host`: Anlage, Pins, Schutz einer vorhandenen venv, Worker-Zahl (#424).

Jeder Test arbeitet auf einer Kopie des Launchers in einem Temp-Ordner; python3, pip und pytest sind
Attrappen. Es wird nie ein echtes Paket installiert und die venv des Klons nie angefasst.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from tests.support import ROOT

# Fake-python der venv: protokolliert Aufrufe; `-c` (Import-Pruefung) gelingt nur mit IMPORT_OK=1 im Ordner.
FAKE_PYTHON = """#!/bin/sh
echo "$*" >> "$(dirname "$0")/../aufrufe.txt"
if [ "$1" = "-c" ]; then [ -e "$(dirname "$0")/../import-ok" ]; exit $?; fi
exit 0
"""
FAKE_PIP_FEHLER = '#!/bin/sh\necho "pip $*" >> "$(dirname "$0")/../aufrufe.txt"\nexit 1\n'
FAKE_PIP_OK = '#!/bin/sh\necho "pip $*" >> "$(dirname "$0")/../aufrufe.txt"\ntouch "$(dirname "$0")/../import-ok"\nexit 0\n'


def _skript(pfad: Path, inhalt: str) -> None:
    pfad.parent.mkdir(parents=True, exist_ok=True)
    pfad.write_text(inhalt, encoding="utf-8")
    pfad.chmod(0o755)


def _venv(repo: Path, pip: str, import_ok: bool = False) -> Path:
    venv = repo / ".brain" / "host-venv"
    _skript(venv / "bin" / "python", FAKE_PYTHON)
    _skript(venv / "bin" / "pip", pip)
    if import_ok:
        (venv / "import-ok").touch()
    return venv


def _repo(tmp_path: Path) -> Path:
    repo = tmp_path / "repo"
    repo.mkdir()
    shutil.copy2(ROOT / "brain", repo / "brain")
    return repo


def _lauf(
    repo: Path, tmp_path: Path, *, python3_shim: str | None = None, **extra: str
) -> subprocess.CompletedProcess[str]:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir(exist_ok=True)
    if python3_shim is not None:
        _skript(bin_dir / "python3", python3_shim)
    env = {
        k: v
        for k, v in os.environ.items()
        if k not in ("BRAIN_IM_CONTAINER", "BRAIN_WURZEL", "BRAIN_TEST_WORKER")
    }
    env.update(
        PATH=f"{bin_dir}{os.pathsep}{env.get('PATH', '')}",
        HOME=str(tmp_path / "home"),
        XDG_DATA_HOME=str(tmp_path / "daten"),
        BRAIN_KEINE_COMPLETION="1",
        **extra,
    )
    return subprocess.run(
        [str(repo / "brain"), "test", "--host"],
        cwd=repo,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )


def test_fehlgeschlagenes_pip_laesst_vorhandene_venv_stehen(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    venv = _venv(repo, FAKE_PIP_FEHLER)
    r = _lauf(repo, tmp_path)
    assert r.returncode == 1, r.stdout + r.stderr
    assert "pip install" in r.stderr
    assert (venv / "bin" / "python").is_file(), "vorhandene venv wurde geloescht"


def test_fehlgeschlagenes_pip_verwirft_neu_angelegte_venv(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    shim = (
        '#!/bin/sh\nv="$3"\nmkdir -p "$v/bin"\n'
        f'cp {tmp_path}/fake-python "$v/bin/python"\ncp {tmp_path}/fake-pip "$v/bin/pip"\n'
    )
    _skript(tmp_path / "fake-python", FAKE_PYTHON)
    _skript(tmp_path / "fake-pip", FAKE_PIP_FEHLER)
    r = _lauf(repo, tmp_path, python3_shim=shim)
    assert r.returncode == 1, r.stdout + r.stderr
    assert not (repo / ".brain" / "host-venv").exists()


def test_vorhandene_venv_mit_importierbaren_paketen_laeuft_trotz_pip_fehler_weiter(
    tmp_path: Path,
) -> None:
    repo = _repo(tmp_path)
    venv = _venv(repo, FAKE_PIP_FEHLER, import_ok=True)
    r = _lauf(repo, tmp_path)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "Warnung" in r.stderr
    assert (venv / "bin" / "python").is_file()


def test_pins_werden_installiert_vermerkt_und_nicht_wiederholt(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    venv = _venv(repo, FAKE_PIP_OK)
    assert _lauf(repo, tmp_path).returncode == 0
    pins = (venv / ".pins").read_text(encoding="utf-8").split()
    assert pins, "kein Pin-Vermerk"
    assert all("==" in p for p in pins), pins
    assert {p.split("==")[0] for p in pins} == {"pytest", "pyyaml", "pytest-xdist"}
    # Zweiter Lauf: Marker passt, Import gelingt, kein weiteres pip.
    (venv / "aufrufe.txt").unlink()
    assert _lauf(repo, tmp_path).returncode == 0
    assert "pip" not in (venv / "aufrufe.txt").read_text(encoding="utf-8")


def _pytest_aufruf(venv: Path) -> str:
    zeilen = (venv / "aufrufe.txt").read_text(encoding="utf-8").splitlines()
    return [z for z in zeilen if z.startswith("-m pytest")][-1]


def test_worker_zahl_standard_vier_und_ueberschreibbar(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    venv = _venv(repo, FAKE_PIP_OK, import_ok=True)
    (venv / ".pins").write_text("egal", encoding="utf-8")
    assert _lauf(repo, tmp_path).returncode == 0
    assert " -n 4 " in _pytest_aufruf(venv)
    assert _lauf(repo, tmp_path, BRAIN_TEST_WORKER="2").returncode == 0
    assert " -n 2 " in _pytest_aufruf(venv)


def test_ungueltiger_worker_gibt_klare_meldung_vor_jeder_venv_arbeit(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    for wert in ("abc", "0", "-2", "2x", "1.5", "25x", "44;ls", "4;ls", "007"):
        r = _lauf(repo, tmp_path, BRAIN_TEST_WORKER=wert)
        assert r.returncode != 0, wert
        assert "BRAIN_TEST_WORKER" in r.stderr, r.stderr
        assert wert in r.stderr, r.stderr
        assert "Traceback" not in r.stderr
        assert not (repo / ".brain").exists(), "venv-Arbeit vor der Pruefung"


def test_worker_auto_ist_gueltig(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    venv = _venv(repo, FAKE_PIP_OK, import_ok=True)
    (venv / ".pins").write_text("egal", encoding="utf-8")
    assert _lauf(repo, tmp_path, BRAIN_TEST_WORKER="auto").returncode == 0
    assert " -n auto " in _pytest_aufruf(venv)


def test_gueltige_worker_zahlen_bleiben_gueltig(tmp_path: Path) -> None:
    repo = _repo(tmp_path)
    venv = _venv(repo, FAKE_PIP_OK, import_ok=True)
    (venv / ".pins").write_text("egal", encoding="utf-8")
    for wert in ("2", "16"):
        assert _lauf(repo, tmp_path, BRAIN_TEST_WORKER=wert).returncode == 0, wert
        assert f" -n {wert} " in _pytest_aufruf(venv)
