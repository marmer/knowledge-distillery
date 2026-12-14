"""Pre-Push-Hook (.githooks/pre-push): bricht ab, wenn ein Branch auffällig viele Commits gegenüber dem Standardbranch hat.

Alles synthetisch: Bare-Repo als Remote, Klon im Temp-Ordner, echter `git push` mit aktivem Hook.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from tests.support import ROOT

HOOK = ROOT / ".githooks" / "pre-push"


def _git(cwd: Path, *args: str, env: dict | None = None, check: bool = True):
    e = {
        **os.environ,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@e",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@e",
        **(env or {}),
    }
    return subprocess.run(
        ["git", *args], cwd=cwd, env=e, check=check, capture_output=True, text=True
    )


def _commits(klon: Path, anzahl: int) -> None:
    """Legt anzahl leere Commits an (schnell, ohne Dateien)."""
    for i in range(anzahl):
        _git(klon, "commit", "-q", "--allow-empty", "-m", f"c{i}")


def _aufbau(tmp: Path, vorsprung: int) -> Path:
    """Klon, dessen lokales main um vorsprung Commits vor origin/main liegt; darauf ein Branch mit einem Commit."""
    origin, klon = tmp / "origin.git", tmp / "klon"
    _git(tmp, "init", "-q", "--bare", "-b", "main", str(origin))
    _git(tmp, "clone", "-q", str(origin), str(klon))
    _commits(klon, 1)
    _git(klon, "push", "-q", "origin", "main")
    (klon / ".githooks").mkdir()
    shutil.copy(HOOK, klon / ".githooks" / "pre-push")
    _git(klon, "config", "core.hooksPath", ".githooks")
    _commits(klon, vorsprung)
    _git(klon, "checkout", "-q", "-b", "feature")
    _commits(klon, 1)
    return klon


def _push(klon: Path, env: dict | None = None, ziel: str = "feature"):
    return _git(klon, "push", "origin", f"feature:{ziel}", env=env, check=False)


def test_fremde_commits_ueber_der_schwelle_brechen_den_push_ab(tmp_path):
    klon = _aufbau(tmp_path, 51)
    r = _push(klon)
    assert r.returncode != 0
    assert "52 Commits" in r.stderr
    assert "PUSH_BASIS_OK=1" in r.stderr
    assert "feature" not in _git(tmp_path / "origin.git", "branch", "--list").stdout


def test_override_per_umgebungsvariable_laesst_den_push_durch(tmp_path):
    klon = _aufbau(tmp_path, 51)
    r = _push(klon, {"PUSH_BASIS_OK": "1"})
    assert r.returncode == 0, r.stderr
    assert "feature" in _git(tmp_path / "origin.git", "branch", "--list").stdout


def test_kleiner_branch_wird_gemeldet_und_nicht_blockiert(tmp_path):
    klon = _aufbau(tmp_path, 0)
    r = _push(klon)
    assert r.returncode == 0, r.stderr
    assert "1 Commit" in r.stderr


def test_schwelle_ist_per_umgebungsvariable_aenderbar(tmp_path):
    klon = _aufbau(tmp_path, 3)
    r = _push(klon, {"PUSH_BASIS_SCHWELLE": "2"})
    assert r.returncode != 0
    assert "4 Commits" in r.stderr


def test_push_auf_den_standardbranch_selbst_wird_nicht_geprueft(tmp_path):
    klon = _aufbau(tmp_path, 51)
    r = _push(klon, ziel="main")
    assert r.returncode == 0, r.stderr
