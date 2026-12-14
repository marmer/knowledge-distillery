"""tests/mr-abschliessen.sh: Merge mit Retry bei 405, Ticket nur bei state: merged, lokales main per ff.

Alles synthetisch: ein glab-Fake im PATH (Temp-Ordner), ein lokales Bare-Repo als origin. Kein echter MR.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from tests.support import ROOT

SKRIPT = ROOT / "tests" / "mr-abschliessen.sh"

GLAB_FAKE = """#!/bin/bash
echo "$*" >> "$FAKE_LOG"
case "$1 $2" in
  "mr merge")
    n=$(grep -c '^mr merge' "$FAKE_LOG")
    if [ "$n" -le "$FAKE_405" ]; then echo "405 Method Not Allowed" >&2; exit 1; fi
    exit 0 ;;
  "mr view")
    printf 'title:\\tx\\nstate:\\t%s\\n' "$FAKE_STATE" ;;
  *) exit 0 ;;
esac
"""


def _git(cwd: Path, *args: str) -> str:
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@e",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@e",
    }
    return subprocess.run(
        ["git", *args], cwd=cwd, env=env, check=True, capture_output=True, text=True
    ).stdout.strip()


def _lauf(
    tmp: Path,
    erster_405: int,
    state: str,
    worktree: bool = False,
    blockiert: bool = False,
    ohne_main: bool = False,
):
    """Baut Bare-Origin und Klon auf und ruft das Skript auf.

    worktree: Aufruf aus einem Worktree, main bleibt im Hauptklon ausgecheckt.
    ohne_main: Der Hauptklon steht auf einem anderen Branch, main ist nirgends ausgecheckt.
    blockiert: fremde (unversionierte) Datei im Hauptklon verhindert den ff.
    """
    bin_ = tmp / "bin"
    bin_.mkdir()
    glab = bin_ / "glab"
    glab.write_text(GLAB_FAKE)
    glab.chmod(0o755)
    origin, klon, zweit = tmp / "origin.git", tmp / "klon", tmp / "zweit"
    _git(tmp, "init", "-q", "--bare", "-b", "main", str(origin))
    _git(tmp, "clone", "-q", str(origin), str(klon))
    (klon / "a").write_text("1")
    _git(klon, "add", "a")
    _git(klon, "commit", "-qm", "eins")
    _git(klon, "push", "-q", "origin", "main")
    _git(tmp, "clone", "-q", str(origin), str(zweit))
    (zweit / "b").write_text("2")
    _git(zweit, "add", "b")
    _git(zweit, "commit", "-qm", "zwei")
    _git(zweit, "push", "-q", "origin", "main")
    log = tmp / "glab.log"
    log.write_text("")
    env = {
        **os.environ,
        "PATH": f"{bin_}:{os.environ['PATH']}",
        "FAKE_LOG": str(log),
        "FAKE_405": str(erster_405),
        "FAKE_STATE": state,
        "MR_ABSCHLIESSEN_PAUSE": "0",
    }
    aufruf = klon
    if worktree:
        aufruf = tmp / "wt"
        _git(klon, "worktree", "add", "-q", "-b", "feature", str(aufruf), "main")
    if ohne_main:
        _git(klon, "checkout", "-q", "-b", "andere")
    if blockiert:
        (klon / "b").write_text("lokal")  # unversionierte Datei blockiert den ff
    r = subprocess.run(
        ["bash", str(SKRIPT), "7", "9"], cwd=aufruf, env=env, capture_output=True, text=True
    )
    calls = log.read_text().splitlines()
    return r, calls, _git(klon, "rev-parse", "main"), _git(origin, "rev-parse", "main"), klon


def test_405_wird_wiederholt_dann_ticket_geschlossen_und_main_gezogen(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 2, "merged")
    assert r.returncode == 0, r.stderr
    assert sum(c.startswith("mr merge") for c in calls) == 3
    assert "issue close 9" in calls
    assert lokal == remote


def test_hoechstens_fuenf_versuche_und_kein_schliessen_ohne_merged(tmp_path):
    r, calls, _, _, _ = _lauf(tmp_path, 99, "opened")
    assert r.returncode != 0
    assert sum(c.startswith("mr merge") for c in calls) == 5
    assert not any(c.startswith("issue close") for c in calls)


def test_ticket_nur_bei_state_merged_auch_wenn_merge_exit_null(tmp_path):
    r, calls, _, _, _ = _lauf(tmp_path, 0, "opened")
    assert r.returncode != 0
    assert not any(c.startswith("issue close") for c in calls)


def test_worktree_zieht_main_im_hauptklon_per_ff(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 0, "merged", worktree=True)
    assert r.returncode == 0, r.stderr
    assert "refusing" not in r.stderr
    assert "issue close 9" in calls
    assert lokal == remote


def test_worktree_ff_blockiert_hinweis_und_exit_erst_nach_schliessen(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 0, "merged", worktree=True, blockiert=True)
    assert "issue close 9" in calls
    assert r.returncode != 0
    assert "main" in r.stderr and "nicht gezogen" in r.stderr
    assert lokal != remote


def test_aufruf_im_hauptklon_zieht_main_per_ff(tmp_path):
    r, calls, lokal, remote, klon = _lauf(tmp_path, 0, "merged")
    assert r.returncode == 0, r.stderr
    assert r.stderr == ""
    assert "issue close 9" in calls
    assert lokal == remote
    assert _git(klon, "rev-parse", "HEAD") == remote
    assert _git(klon, "status", "--porcelain") == ""


def test_pfad_mit_leerzeichen_im_worktree_und_im_hauptklon(tmp_path):
    for i, worktree in enumerate((False, True)):
        basis = tmp_path / f"mit Leer zeichen {i}"
        basis.mkdir()
        r, calls, lokal, remote, _ = _lauf(basis, 0, "merged", worktree=worktree)
        assert r.returncode == 0, r.stderr
        assert "issue close 9" in calls
        assert lokal == remote


def test_hinweis_quotet_pfad_mit_leerzeichen_kopierbar(tmp_path):
    basis = tmp_path / "mit Leerzeichen"
    basis.mkdir()
    r, calls, lokal, remote, klon = _lauf(basis, 0, "merged", worktree=True, blockiert=True)
    assert r.returncode != 0
    assert "issue close 9" in calls
    assert f"git -C '{klon}' merge --ff-only origin/main" in r.stderr
    assert lokal != remote


def test_hinweis_mit_apostroph_im_pfad_ist_kopierbar(tmp_path):
    basis = tmp_path / "Meiers 'Klon' \"x\" $HOME"
    basis.mkdir()
    r, calls, lokal, remote, klon = _lauf(basis, 0, "merged", worktree=True, blockiert=True)
    assert r.returncode != 0
    assert "issue close 9" in calls
    assert "'" in str(klon)
    befehl = r.stderr.split("Dort klaeren: ", 1)[1].strip()
    assert befehl.startswith("git ")
    # Die Shell zerlegt den Befehl wie beim Kopieren; printf statt git zeigt die Argumente einzeln.
    zerlegt = subprocess.run(
        ["bash", "-c", "printf '%s\\n' " + befehl[len("git ") :]],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    assert zerlegt == ["-C", str(klon), "merge", "--ff-only", "origin/main"]
    # Und der Befehl selbst wirkt: nach Wegraeumen der blockierenden Datei zieht er main.
    (klon / "b").unlink()
    subprocess.run(["bash", "-c", befehl], check=True, capture_output=True)
    assert _git(klon, "rev-parse", "main") == remote


def test_main_nirgends_ausgecheckt_wird_per_fetch_gezogen(tmp_path):
    r, calls, lokal, remote, klon = _lauf(tmp_path, 0, "merged", ohne_main=True)
    assert r.returncode == 0, r.stderr
    assert "issue close 9" in calls
    assert lokal == remote
    assert _git(klon, "rev-parse", "--abbrev-ref", "HEAD") == "andere"


def test_main_nirgends_ausgecheckt_mit_leerzeichen_im_pfad(tmp_path):
    basis = tmp_path / "mit Leerzeichen"
    basis.mkdir()
    r, calls, lokal, remote, _ = _lauf(basis, 0, "merged", ohne_main=True, worktree=True)
    assert r.returncode == 0, r.stderr
    assert lokal == remote


def test_blockade_im_hauptklon_direkter_aufruf_laesst_klon_unveraendert(tmp_path):
    r, calls, lokal, remote, klon = _lauf(tmp_path, 0, "merged", blockiert=True)
    assert r.returncode != 0
    assert "issue close 9" in calls  # Ticket ist da schon geschlossen
    assert "nicht gezogen" in r.stderr
    assert lokal != remote
    assert (klon / "b").read_text() == "lokal"  # fremde Aenderung bleibt unangetastet
    assert _git(klon, "status", "--porcelain") == "?? b"
