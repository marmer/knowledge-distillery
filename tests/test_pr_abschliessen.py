"""tests/pr-abschliessen.sh: Auto-Merge anschalten, auf MERGED warten, Ticket nur bei MERGED, lokales main per ff.

Alles synthetisch: ein gh-Fake im PATH (Temp-Ordner), ein lokales Bare-Repo als origin. Kein echter PR.
"""

from __future__ import annotations

import os
import subprocess
from dataclasses import dataclass
from pathlib import Path

from tests.support import ROOT

SKRIPT = ROOT / "tests" / "pr-abschliessen.sh"

GH_FAKE = """#!/bin/bash
echo "$*" >> "$FAKE_LOG"
case "$1 $2" in
  "pr merge")
    [ -n "$FAKE_MERGE_FEHLER" ] && { echo "merge fehlgeschlagen" >&2; exit 1; }
    exit 0 ;;
  "pr view")
    # Abfragen werden an ihrem --json-Feld erkannt, nicht an einer Teilzeichenkette irgendwo im Aufruf.
    case " $* " in
      *" --json autoMergeRequest "*)
        [ -n "$FAKE_AUTO_FEHLER" ] && { echo "abfrage fehlgeschlagen" >&2; exit 1; }
        echo "${FAKE_AUTO:-false}"; exit 0 ;;
    esac
    [ -n "$FAKE_VIEW_FEHLER" ] && { echo "view fehlgeschlagen" >&2; exit 1; }
    # FAKE_OFFEN Abfragen lang OPEN, danach FAKE_ENDE (MERGED oder CLOSED)
    n=$(grep -c '^pr view .*--json state' "$FAKE_LOG")
    if [ "$n" -le "$FAKE_OFFEN" ]; then echo OPEN; else echo "$FAKE_ENDE"; fi ;;
  "issue close")
    [ -n "$FAKE_CLOSE_FEHLER" ] && { echo "close fehlgeschlagen" >&2; exit 1; }
    [ -n "$FAKE_ORIGIN_WEG" ] && mv "$FAKE_ORIGIN_WEG" "$FAKE_ORIGIN_WEG.weg"
    exit 0 ;;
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


@dataclass
class Szenario:
    """Schalter fuer den gh-Fake und den Aufbau der Repos in `_lauf`.

    worktree: Aufruf aus einem Worktree, main bleibt im Hauptklon ausgecheckt.
    ohne_main: Der Hauptklon steht auf einem anderen Branch, main ist nirgends ausgecheckt.
    merge_fehler: Der gh-Fake lehnt `pr merge` ab (Exit 1).
    auto_aktiv: Der gh-Fake meldet nach einem abgelehnten `pr merge`, dass Auto-Merge schon aktiv ist.
    auto_abfrage_fehler: Der gh-Fake lehnt die Abfrage des Auto-Merge-Stands ab (Netz, Rechte).
    close_fehler: Der gh-Fake lehnt `issue close` ab.
    view_fehler: Der gh-Fake lehnt die Zustandsabfrage `pr view` ab.
    origin_weg: Der gh-Fake entfernt beim `issue close` das Origin-Repo; das folgende `git fetch` scheitert.
    blockiert: fremde (unversionierte) Datei im Hauptklon verhindert den ff.
    """

    worktree: bool = False
    blockiert: bool = False
    ohne_main: bool = False
    merge_fehler: bool = False
    auto_aktiv: bool = False
    auto_abfrage_fehler: bool = False
    close_fehler: bool = False
    view_fehler: bool = False
    origin_weg: bool = False


def _lauf(tmp: Path, offen: int, ende: str, szenario: Szenario | None = None):
    """Baut Bare-Origin und Klon auf und ruft das Skript mit dem Szenario auf."""
    sz = szenario or Szenario()
    bin_ = tmp / "bin"
    bin_.mkdir()
    gh = bin_ / "gh"
    gh.write_text(GH_FAKE)
    gh.chmod(0o755)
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
    log = tmp / "gh.log"
    log.write_text("")
    env = {
        **os.environ,
        "PATH": f"{bin_}:{os.environ['PATH']}",
        "FAKE_LOG": str(log),
        "FAKE_OFFEN": str(offen),
        "FAKE_ENDE": ende,
        "FAKE_MERGE_FEHLER": "1" if sz.merge_fehler else "",
        "FAKE_AUTO": "true" if sz.auto_aktiv else "false",
        "FAKE_AUTO_FEHLER": "1" if sz.auto_abfrage_fehler else "",
        "FAKE_CLOSE_FEHLER": "1" if sz.close_fehler else "",
        "FAKE_VIEW_FEHLER": "1" if sz.view_fehler else "",
        "FAKE_ORIGIN_WEG": str(origin) if sz.origin_weg else "",
        "PR_ABSCHLIESSEN_PAUSE": "0",
        "PR_ABSCHLIESSEN_VERSUCHE": "5",
    }
    aufruf = klon
    if sz.worktree:
        aufruf = tmp / "wt"
        _git(klon, "worktree", "add", "-q", "-b", "feature", str(aufruf), "main")
    if sz.ohne_main:
        _git(klon, "checkout", "-q", "-b", "andere")
    if sz.blockiert:
        (klon / "b").write_text("lokal")  # unversionierte Datei blockiert den ff
    r = subprocess.run(
        ["bash", str(SKRIPT), "7", "9"], cwd=aufruf, env=env, capture_output=True, text=True
    )
    calls = log.read_text().splitlines()
    origin_jetzt = origin.with_name("origin.git.weg") if sz.origin_weg else origin
    return r, calls, _git(klon, "rev-parse", "main"), _git(origin_jetzt, "rev-parse", "main"), klon


def test_bereits_gemergter_pr_schliesst_ticket_ohne_erneuten_merge(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 0, "MERGED")
    assert r.returncode == 0, r.stderr
    assert not any(c.startswith("pr merge") for c in calls)
    assert "issue close 9" in calls
    assert lokal == remote


def test_offener_pr_bekommt_auto_merge_und_es_wird_auf_merged_gewartet(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 2, "MERGED")
    assert r.returncode == 0, r.stderr
    assert calls.count("pr merge 7 --auto --squash") == 1
    assert sum(c.startswith("pr view") for c in calls) == 3
    assert calls.index("issue close 9") > calls.index("pr merge 7 --auto --squash")
    assert lokal == remote


def test_ohne_merge_innerhalb_der_versuche_bleibt_ticket_offen(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 99, "MERGED")
    assert r.returncode != 0
    assert "nicht merged" in r.stderr
    assert sum(c.startswith("pr view") for c in calls) <= 6
    assert not any(c.startswith("issue close") for c in calls)
    assert lokal != remote


def test_geschlossener_pr_ohne_merge_bricht_sofort_ab_und_laesst_ticket_offen(tmp_path):
    r, calls, _, _, _ = _lauf(tmp_path, 0, "CLOSED")
    assert r.returncode != 0
    assert "nicht merged" in r.stderr
    assert not any(c.startswith("pr merge") for c in calls)
    assert not any(c.startswith("issue close") for c in calls)


def test_bereits_aktiver_auto_merge_ist_kein_abbruch_wenn_der_pr_danach_merged_ist(tmp_path):
    # Auto-Merge kann schon aktiv sein (gh meldet dann einen Fehler); entscheidend ist der Zustand.
    r, calls, lokal, remote, _ = _lauf(
        tmp_path, 1, "MERGED", Szenario(merge_fehler=True, auto_aktiv=True)
    )
    assert r.returncode == 0, r.stderr
    assert "issue close 9" in calls
    assert lokal == remote


def test_fehlgeschlagener_auto_merge_ohne_aktiven_auto_merge_bricht_klar_ab(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 3, "MERGED", Szenario(merge_fehler=True))
    assert r.returncode != 0
    assert "Auto-Merge" in r.stderr
    assert "Ticket 9 bleibt offen" in r.stderr
    assert not any(c.startswith("issue close") for c in calls)
    assert (
        sum(c.startswith("pr view 7 --json state") for c in calls) == 1
    )  # kein Warten auf einen toten PR
    assert lokal != remote


def test_fehlgeschlagene_zustandsabfrage_bricht_klar_ab(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 0, "MERGED", Szenario(view_fehler=True))
    assert r.returncode != 0
    assert "Zustand" in r.stderr
    assert not any(c.startswith("issue close") for c in calls)
    assert lokal != remote


def test_fehlgeschlagenes_ticket_schliessen_wird_gemeldet_und_main_trotzdem_gezogen(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 0, "MERGED", Szenario(close_fehler=True))
    assert r.returncode != 0
    assert "Ticket 9" in r.stderr
    assert "nicht geschlossen" in r.stderr
    assert lokal == remote


def test_falsche_argumentzahl_ist_aufruffehler(tmp_path):
    r = subprocess.run(["bash", str(SKRIPT), "7"], capture_output=True, text=True)
    assert r.returncode == 2
    assert "Aufruf" in r.stderr


def test_worktree_zieht_main_im_hauptklon_per_ff(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 0, "MERGED", Szenario(worktree=True))
    assert r.returncode == 0, r.stderr
    assert "refusing" not in r.stderr
    assert "issue close 9" in calls
    assert lokal == remote


def test_worktree_ff_blockiert_hinweis_und_exit_erst_nach_schliessen(tmp_path):
    r, calls, lokal, remote, _ = _lauf(
        tmp_path, 0, "MERGED", Szenario(worktree=True, blockiert=True)
    )
    assert "issue close 9" in calls
    assert r.returncode != 0
    assert "main" in r.stderr
    assert "nicht gezogen" in r.stderr
    assert lokal != remote


def test_aufruf_im_hauptklon_zieht_main_per_ff(tmp_path):
    r, calls, lokal, remote, klon = _lauf(tmp_path, 0, "MERGED")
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
        r, calls, lokal, remote, _ = _lauf(basis, 0, "MERGED", Szenario(worktree=worktree))
        assert r.returncode == 0, r.stderr
        assert "issue close 9" in calls
        assert lokal == remote


def test_hinweis_quotet_pfad_mit_leerzeichen_kopierbar(tmp_path):
    basis = tmp_path / "mit Leerzeichen"
    basis.mkdir()
    r, calls, lokal, remote, klon = _lauf(
        basis, 0, "MERGED", Szenario(worktree=True, blockiert=True)
    )
    assert r.returncode != 0
    assert "issue close 9" in calls
    assert f"git -C '{klon}' merge --ff-only origin/main" in r.stderr
    assert lokal != remote


def test_hinweis_mit_apostroph_im_pfad_ist_kopierbar(tmp_path):
    basis = tmp_path / "Meiers 'Klon' \"x\" $HOME"
    basis.mkdir()
    r, calls, lokal, remote, klon = _lauf(
        basis, 0, "MERGED", Szenario(worktree=True, blockiert=True)
    )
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
    r, calls, lokal, remote, klon = _lauf(tmp_path, 0, "MERGED", Szenario(ohne_main=True))
    assert r.returncode == 0, r.stderr
    assert "issue close 9" in calls
    assert lokal == remote
    assert _git(klon, "rev-parse", "--abbrev-ref", "HEAD") == "andere"


def test_main_nirgends_ausgecheckt_mit_leerzeichen_im_pfad(tmp_path):
    basis = tmp_path / "mit Leerzeichen"
    basis.mkdir()
    r, calls, lokal, remote, _ = _lauf(basis, 0, "MERGED", Szenario(ohne_main=True, worktree=True))
    assert r.returncode == 0, r.stderr
    assert lokal == remote


def test_blockade_im_hauptklon_direkter_aufruf_laesst_klon_unveraendert(tmp_path):
    r, calls, lokal, remote, klon = _lauf(tmp_path, 0, "MERGED", Szenario(blockiert=True))
    assert r.returncode != 0
    assert "issue close 9" in calls  # Ticket ist da schon geschlossen
    assert "nicht gezogen" in r.stderr
    assert lokal != remote
    assert (klon / "b").read_text() == "lokal"  # fremde Aenderung bleibt unangetastet
    assert _git(klon, "status", "--porcelain") == "?? b"


def test_abfragefehler_beim_auto_merge_wird_von_nicht_aktiv_unterschieden(tmp_path):
    r, calls, lokal, remote, _ = _lauf(
        tmp_path, 3, "MERGED", Szenario(merge_fehler=True, auto_abfrage_fehler=True)
    )
    assert r.returncode != 0
    assert "nicht abfragbar" in r.stderr
    assert "Ticket 9 bleibt offen" in r.stderr
    assert not any(c.startswith("issue close") for c in calls)
    assert lokal != remote


def test_fehlgeschlagener_fetch_nach_dem_schliessen_wird_klar_gemeldet(tmp_path):
    r, calls, lokal, remote, _ = _lauf(tmp_path, 0, "MERGED", Szenario(origin_weg=True))
    assert r.returncode != 0
    assert "issue close 9" in calls
    assert "git fetch origin main ist fehlgeschlagen" in r.stderr
