"""tests/klassifizieren.py: Die Gate-Pipeline überspringt die teuren Jobs nur bei Doku-only-Pull Requests (#29, ADR 0010).

Der erste Teil prüft die Klassifizierung über die Schnittstelle des Skripts. Der zweite erzwingt,
dass die Allowlist zu den Lesezugriffen von Tests und Werkzeugen passt: kein Test und kein Werkzeug
liest Dateien unter den Skip-Pfaden; wird das nötig, schlägt dieser Test fehl und erzwingt die
Anpassung. README.md steht bewusst nicht auf der Allowlist, weil
tests/test_brain_ui_image.py das Repo-README liest.
"""

from __future__ import annotations

import io
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path

import pytest

from tests import klassifizieren
from tests.support import ROOT

SKRIPT = ROOT / "tests" / "klassifizieren.py"

# Pfade, deren Lesezugriffe der Enforcement-Test prüft: von den übersprungenen Jobs (tests, host,
# images, image-scan, sonar) gelesen.
PRUEF_ORDNER = ("tests", "llm-wiki/test", "llm-wiki/src", "llm-wiki/launcher", ".githooks", "dev")
PRUEF_DATEIEN = ("brain", "startBrainUI.sh")
# Das Klassifizierungs-Skript definiert die Liste, sein Test nennt Pfade als Testeingaben; beide
# lesen keine Dateien unter den Skip-Pfaden und sind daher vom Scan ausgenommen.
AUSGENOMMEN = {Path(klassifizieren.__file__).resolve(), Path(__file__).resolve()}
KOMMENTAR_ANFANG = ("#", "//", "*", "/*")


def _volllauf(*pfade: str, event: str = "pull_request") -> bool:
    return klassifizieren.volllauf(event, list(pfade))


def _aufruf(*pfade: str, event: str = "pull_request") -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(SKRIPT), "--event", event],
        input="\n".join(pfade),
        capture_output=True,
        text=True,
    )


def _gepruefte_dateien() -> Iterator[Path]:
    for ordner in PRUEF_ORDNER:
        for datei in sorted((ROOT / ordner).rglob("*")):
            if "__pycache__" in datei.parts or datei.suffix == ".pyc" or not datei.is_file():
                continue
            if datei.resolve() not in AUSGENOMMEN:
                yield datei
    for name in PRUEF_DATEIEN:
        datei = ROOT / name
        if datei.resolve() not in AUSGENOMMEN:
            yield datei


def _stellen_mit_muster(datei: Path, muster: str) -> list[str]:
    text = datei.read_text(encoding="utf-8", errors="replace")
    funde = []
    for nr, zeile in enumerate(text.splitlines(), start=1):
        code = zeile.lstrip()
        if code.startswith(KOMMENTAR_ANFANG):
            continue
        if muster in code:
            funde.append(f"{datei.relative_to(ROOT)}:{nr}: {code.strip()}")
    return funde


def _lesezugriffe_auf_skip_pfade() -> list[str]:
    funde: list[str] = []
    for muster in klassifizieren.UEBERSPRINGBARE_PFADSMUSTER:
        for datei in _gepruefte_dateien():
            funde.extend(_stellen_mit_muster(datei, muster))
    return funde


def test_klassifizieren_sollte_einen_doku_only_pull_ueberspringen_lassen():
    assert _volllauf("docs/adr/0010-veroeffentlichung-und-gate-pipeline.md") is False


def test_klassifizieren_sollte_mehrere_doku_dateien_zusammen_ueberspringen_lassen():
    assert _volllauf("docs/agents/orchestrierung.md", "docs/research/okf-v0.3.md") is False


@pytest.mark.parametrize(
    "pfad",
    [
        "llm-wiki/skills/brain-lint/SKILL.md",
        "llm-wiki/vorlage/AGENTS.md",
        "llm-wiki/fixtures/brain-format-2-leer/brain",
        "beispiele/leitstand-sued/content/index.md",
        ".agents/skills/brain-lint/SKILL.md",
        ".claude/skills/brain-lint/SKILL.md",
    ],
)
def test_klassifizieren_sollte_diese_pfade_trotz_markdown_nicht_als_doku_werten(pfad):
    assert _volllauf(pfad) is True


@pytest.mark.parametrize(
    "pfad",
    [
        ".github/workflows/ci.yml",
        "llm-wiki/Dockerfile",
        "brain-ui/Dockerfile",
        "llm-wiki/package-lock.json",
        "tests/test_klassifizieren.py",
        ".githooks/pre-commit",
        "brain",
        "startBrainUI.sh",
    ],
)
def test_klassifizieren_sollte_diese_pipeline_und_werkzeug_pfade_zum_vollen_lauf_zwingen(pfad):
    assert _volllauf(pfad) is True


def test_klassifizieren_sollte_eine_readme_aenderung_zum_vollen_lauf_zwingen():
    assert _volllauf("README.md") is True


@pytest.mark.parametrize("pfad", ["docs.md", "docs", "technik/docs/a.md", "docsx/a.md"])
def test_klassifizieren_sollte_aehnliche_pfade_nicht_als_doku_werten(pfad):
    assert _volllauf(pfad) is True


def test_klassifizieren_sollte_eine_gemischte_aenderung_zum_vollen_lauf_zwingen():
    assert _volllauf("docs/agents/orchestrierung.md", "brain") is True


def test_klassifizieren_sollte_einen_unbekannten_pfad_zum_vollen_lauf_zwingen():
    assert _volllauf("irgendwo/neu.txt") is True


def test_klassifizieren_sollte_einen_leeren_diff_zum_vollen_lauf_zwingen():
    assert _volllauf() is True


@pytest.mark.parametrize("event", ["push", "schedule", "workflow_dispatch"])
def test_klassifizieren_sollte_andere_events_als_pull_request_immer_voll_stehen_lassen(event):
    assert _volllauf("docs/agents/orchestrierung.md", event=event) is True


def test_klassifizieren_sollte_als_kommando_einen_doku_pull_ueberspringen_melden(
    monkeypatch, capsys
):
    monkeypatch.setattr(sys, "argv", ["klassifizieren.py", "--event", "pull_request"])
    monkeypatch.setattr(sys, "stdin", io.StringIO("docs/adr/0010.md\n"))

    status = klassifizieren.main()

    assert status == 0
    assert capsys.readouterr().out == "false\n"


def test_klassifizieren_sollte_als_kommando_einen_unbekannten_pfad_zum_vollen_lauf_melden(
    monkeypatch, capsys
):
    monkeypatch.setattr(sys, "argv", ["klassifizieren.py", "--event", "pull_request"])
    monkeypatch.setattr(sys, "stdin", io.StringIO("irgendwo/neu.txt\n"))

    status = klassifizieren.main()

    assert status == 0
    assert capsys.readouterr().out == "true\n"


def test_klassifizieren_sollte_ohne_event_angabe_fehlschlagen(monkeypatch):
    monkeypatch.setattr(sys, "argv", ["klassifizieren.py"])

    with pytest.raises(SystemExit) as abbruch:
        klassifizieren.main()

    assert abbruch.value.code == 2


def test_klassifizieren_sollte_sich_als_eigenes_kommando_aufrufen_lassen():
    r = _aufruf("docs/adr/0010.md")

    assert r.returncode == 0, r.stderr
    assert r.stdout == "false\n"


def test_allowlist_sollte_zu_den_lesezugriffen_von_tests_und_werkzeugen_passen():
    funde = _lesezugriffe_auf_skip_pfade()

    assert not funde, (
        "Diese Stellen lesen Pfade, die die Gate-Pipeline überspringen dürfen (Allowlist in "
        f"tests/klassifizieren.py): {funde}"
    )
