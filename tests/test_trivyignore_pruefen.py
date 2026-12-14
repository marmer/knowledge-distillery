"""tests/trivyignore-pruefen.py: Ausnahmen des Image-Scans nur mit Begründung und Ablaufdatum (#435)."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from tests.support import ROOT

SKRIPT = ROOT / "tests" / "trivyignore-pruefen.py"
HEUTE = "2026-12-14"

GUT = """\
vulnerabilities:
  - id: CVE-2099-0001
    purls:
      - "pkg:npm/beispiel@1.0.0"
    statement: Nicht erreichbar, der betroffene Pfad wird nicht aufgerufen.
    expired_at: 2027-01-31
misconfigurations: []
"""


def _lauf(tmp_path: Path, text: str | None, *, einfach: bool = False):
    if text is not None:
        (tmp_path / ".trivyignore.yaml").write_text(text, encoding="utf-8")
    if einfach:
        (tmp_path / ".trivyignore").write_text("CVE-2099-0002\n", encoding="utf-8")
    return subprocess.run(
        [sys.executable, str(SKRIPT), str(tmp_path / ".trivyignore.yaml"), "--heute", HEUTE],
        capture_output=True,
        text=True,
    )


def test_gueltige_ausnahme_wird_akzeptiert(tmp_path):
    r = _lauf(tmp_path, GUT)
    assert r.returncode == 0, r.stderr


def test_fehlende_datei_ist_in_ordnung(tmp_path):
    assert _lauf(tmp_path, None).returncode == 0


def test_ohne_begruendung_wird_abgelehnt(tmp_path):
    r = _lauf(
        tmp_path,
        GUT.replace(
            "    statement: Nicht erreichbar, der betroffene Pfad wird nicht aufgerufen.\n", ""
        ),
    )
    assert r.returncode == 1
    assert "Begründung" in r.stderr


def test_zu_kurze_begruendung_wird_abgelehnt(tmp_path):
    r = _lauf(
        tmp_path, GUT.replace("Nicht erreichbar, der betroffene Pfad wird nicht aufgerufen.", "ok")
    )
    assert r.returncode == 1
    assert "Begründung" in r.stderr


def test_ohne_ablaufdatum_wird_abgelehnt(tmp_path):
    r = _lauf(tmp_path, GUT.replace("    expired_at: 2027-01-31\n", ""))
    assert r.returncode == 1
    assert "expired_at" in r.stderr


def test_abgelaufene_ausnahme_wird_abgelehnt(tmp_path):
    r = _lauf(tmp_path, GUT.replace("2027-01-31", "2026-12-13"))
    assert r.returncode == 1
    assert "abgelaufen" in r.stderr


def test_zu_ferner_ablauf_wird_abgelehnt(tmp_path):
    r = _lauf(tmp_path, GUT.replace("2027-01-31", "2028-01-01"))
    assert r.returncode == 1
    assert "Tage" in r.stderr


def test_ungueltiges_datum_wird_abgelehnt(tmp_path):
    r = _lauf(tmp_path, GUT.replace("2027-01-31", "morgen"))
    assert r.returncode == 1
    assert "kein Datum" in r.stderr


def test_einfache_trivyignore_wird_abgelehnt(tmp_path):
    r = _lauf(tmp_path, GUT, einfach=True)
    assert r.returncode == 1
    assert ".trivyignore" in r.stderr


def test_unbekannte_syntax_wird_abgelehnt(tmp_path):
    r = _lauf(tmp_path, GUT + "irgendwas: {a: b}\n")
    assert r.returncode == 1


def test_eintrag_ohne_id_wird_abgelehnt(tmp_path):
    r = _lauf(tmp_path, GUT.replace("CVE-2099-0001", ""))
    assert r.returncode == 1
    assert "id fehlt" in r.stderr


def test_eingecheckte_liste_ist_gueltig():
    r = subprocess.run(
        [sys.executable, str(SKRIPT), str(ROOT / ".trivyignore.yaml")],
        capture_output=True,
        text=True,
    )
    assert r.returncode == 0, r.stderr


def test_ohne_einschraenkung_wird_abgelehnt(tmp_path):
    r = _lauf(tmp_path, GUT.replace('    purls:\n      - "pkg:npm/beispiel@1.0.0"\n', ""))
    assert r.returncode == 1
    assert "Einschränkung" in r.stderr


def test_leere_einschraenkung_wird_abgelehnt(tmp_path):
    r = _lauf(tmp_path, GUT.replace('      - "pkg:npm/beispiel@1.0.0"\n', ""))
    assert r.returncode == 1
    assert "Einschränkung" in r.stderr


def test_paths_gelten_als_einschraenkung(tmp_path):
    r = _lauf(tmp_path, GUT.replace("purls:", "paths:"))
    assert r.returncode == 0, r.stderr
