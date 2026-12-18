"""dev/fertig-pruefen.sh: Abschlusskriterium eines Agentenauftrags (PR MERGED, Worktree sauber).

Alles synthetisch: ein gh-Fake im PATH (Temp-Ordner), ein echter Git-Worktree in einem Temp-Ordner. Kein Netz,
kein echter PR.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from tests.support import ROOT

SKRIPT = ROOT / "dev" / "fertig-pruefen.sh"

GH_FAKE = """#!/usr/bin/env bash
echo "$*" >> "$FAKE_LOG"
[ -z "${FAKE_API_FEHLER:-}" ] || { echo "api fehlgeschlagen" >&2; exit 1; }
case "$*" in
  "api repos/marmer/knowledge-distillery/pulls/"*) echo "${FAKE_MERGED:-false}" ;;
  *) echo "unerwarteter Aufruf: $*" >&2; exit 9 ;;
esac
"""


def _lauf(
    tmp: Path,
    *args: str,
    merged: str = "true",
    api_fehler: bool = False,
) -> subprocess.CompletedProcess[str]:
    bin_ = tmp / "bin"
    bin_.mkdir(exist_ok=True)
    gh = bin_ / "gh"
    gh.write_text(GH_FAKE, encoding="utf-8")
    gh.chmod(0o755)
    env = {
        **os.environ,
        "PATH": f"{bin_}:{os.environ['PATH']}",
        "FAKE_LOG": str(tmp / "gh.log"),
        "FAKE_MERGED": merged,
        "FAKE_API_FEHLER": "1" if api_fehler else "",
    }
    return subprocess.run(
        ["bash", str(SKRIPT), *args],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def _worktree(tmp: Path) -> Path:
    wt = tmp / "wt"
    wt.mkdir()
    subprocess.run(["git", "init", "-q", str(wt)], check=True)
    return wt


def test_gemergter_pr_ohne_worktree_ist_erfuellt(tmp_path):
    r = _lauf(tmp_path, "7")

    assert r.returncode == 0, r.stderr
    assert "PR #7 MERGED: OK" in r.stdout
    assert "Worktree" not in r.stdout
    assert (tmp_path / "gh.log").read_text(encoding="utf-8").splitlines() == [
        "api repos/marmer/knowledge-distillery/pulls/7 --jq .merged"
    ]


def test_offener_pr_ist_fehlt_und_exit_1(tmp_path):
    r = _lauf(tmp_path, "7", merged="false")

    assert r.returncode == 1
    assert "PR #7 MERGED: FEHLT" in r.stdout
    assert "nicht erfüllt" in r.stderr


def test_nicht_abfragbarer_pr_ist_fehlt_und_exit_1(tmp_path):
    r = _lauf(tmp_path, "7", api_fehler=True)

    assert r.returncode == 1
    assert "PR #7 MERGED: FEHLT" in r.stdout
    assert "nicht abfragbar" in r.stdout


def test_sauberer_worktree_und_gemergter_pr_sind_beide_ok(tmp_path):
    wt = _worktree(tmp_path)

    r = _lauf(tmp_path, "7", str(wt))

    assert r.returncode == 0, r.stderr
    assert "PR #7 MERGED: OK" in r.stdout
    assert f"Worktree {wt} sauber: OK" in r.stdout


def test_unversionierte_datei_im_worktree_ist_fehlt_auch_bei_gemergtem_pr(tmp_path):
    wt = _worktree(tmp_path)
    (wt / "offen.txt").write_text("noch nicht committet", encoding="utf-8")

    r = _lauf(tmp_path, "7", str(wt))

    assert r.returncode == 1
    assert "PR #7 MERGED: OK" in r.stdout
    assert f"Worktree {wt} sauber: FEHLT (1 Einträge" in r.stdout


def test_worktree_ohne_git_ist_fehlt_und_exit_1(tmp_path):
    kein_repo = tmp_path / "nur-ordner"
    kein_repo.mkdir()

    r = _lauf(tmp_path, "7", str(kein_repo))

    assert r.returncode == 1
    assert "kein Git-Worktree" in r.stdout


def test_ohne_pr_nummer_meldet_den_aufruf_mit_exit_2(tmp_path):
    r = _lauf(tmp_path)

    assert r.returncode == 2
    assert "Aufruf" in r.stderr


def test_pr_nummer_mit_text_meldet_den_aufruf_mit_exit_2(tmp_path):
    r = _lauf(tmp_path, "sieben")

    assert r.returncode == 2
    assert not (tmp_path / "gh.log").exists()


def test_zu_viele_argumente_melden_den_aufruf_mit_exit_2(tmp_path):
    r = _lauf(tmp_path, "7", "/tmp", "zuviel")

    assert r.returncode == 2
