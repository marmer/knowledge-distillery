"""Verdrahtung der Gate-Pipeline (Ticket #95, Spec #20).

Die Image-Jobs sind wieder eingeschaltet: images (ci.yml) baut die Images ohne Push, publish (publish.yml)
veröffentlicht sie nach GHCR. Die Runner sind mit einem Docker-Hub-Konto angemeldet, das Docker Hub ablehnt
(`incorrect username or password`, `toomanyrequests`). Deshalb meldet sich jeder Job, der Buildx einrichtet
oder Basis-Images zieht, vorher mit `docker logout` ab und lädt anonym. Diese Tests halten fest:
- images und publish sind eingeschaltet (keine Abschaltung mit if: false), images mit dem Änderungs-Gating;
- jeder Job mit Buildx meldet sich vor dem Buildx-Setup bei Docker Hub ab;
- ci-ok nimmt übersprungene Jobs an, lässt aber echte Fehler rot werden.
"""

from __future__ import annotations

import subprocess

import pytest
import yaml

from tests.support import ROOT

WORKFLOWS = ROOT / ".github" / "workflows"
CI = WORKFLOWS / "ci.yml"
PUBLISH = WORKFLOWS / "publish.yml"
IMAGE_SCAN = WORKFLOWS / "image-scan.yml"
WERKZEUG_ACTION = ROOT / ".github" / "actions" / "werkzeug-image" / "action.yml"
WOCHENLAUF = WORKFLOWS / "mutation-wochenlauf.yml"


def _lade(pfad):
    return yaml.safe_load(pfad.read_text(encoding="utf-8"))


def _ci_ok_skript() -> str:
    schritte = _lade(CI)["jobs"]["ci-ok"]["steps"]
    return next(s["run"] for s in schritte if "run" in s)


def _ergebnis_von_ci_ok(ergebnisse: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["bash", "-c", _ci_ok_skript()],
        env={"ERGEBNISSE": ergebnisse, "PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
        check=False,
    )


def test_images_und_publish_sind_eingeschaltet():
    jobs_ci = _lade(CI)["jobs"]
    jobs_publish = _lade(PUBLISH)["jobs"]

    assert jobs_ci["images"].get("if") == "needs.changes.outputs.voll == 'true'"
    assert "if" not in jobs_publish["publish"], "publish darf keine Abschaltung mehr tragen"


def _logout_vor_buildx(datei, schritte) -> None:
    logout = next(i for i, s in enumerate(schritte) if "docker logout" in s.get("run", ""))
    buildx = next(i for i, s in enumerate(schritte) if "setup-buildx-action" in s.get("uses", ""))

    assert logout < buildx, f"docker logout muss in {datei.name} vor dem Buildx-Setup laufen"


def test_images_meldet_sich_vor_buildx_bei_docker_hub_ab():
    _logout_vor_buildx(CI, _lade(CI)["jobs"]["images"]["steps"])


def test_publish_meldet_sich_vor_buildx_bei_docker_hub_ab():
    _logout_vor_buildx(PUBLISH, _lade(PUBLISH)["jobs"]["publish"]["steps"])


def test_ci_ok_hat_die_image_jobs_weiterhin_als_abhaengigkeit():
    needs = _lade(CI)["jobs"]["ci-ok"]["needs"]

    assert {"images", "image-scan"} <= set(needs)


def test_image_scan_bleibt_aktiv_und_ist_nicht_abgeschaltet():
    job = _lade(CI)["jobs"]["image-scan"]

    assert job.get("if") == "needs.changes.outputs.voll == 'true'"


def test_image_scan_meldet_sich_vor_buildx_bei_docker_hub_ab():
    _logout_vor_buildx(IMAGE_SCAN, _lade(IMAGE_SCAN)["jobs"]["images"]["steps"])


@pytest.mark.parametrize(
    "ergebnisse",
    [
        "success success skipped skipped success success skipped success",
        "success skipped skipped skipped",
    ],
)
def test_ci_ok_akzeptiert_erfolgreiche_und_uebersprungene_jobs(ergebnisse):
    r = _ergebnis_von_ci_ok(ergebnisse)

    assert r.returncode == 0, r.stderr


@pytest.mark.parametrize(
    "ergebnisse",
    [
        "success failure skipped",
        "success cancelled skipped",
        "success skipped timed_out",
    ],
)
def test_ci_ok_laesst_echte_fehler_rot_werden(ergebnisse):
    r = _ergebnis_von_ci_ok(ergebnisse)

    assert r.returncode != 0


def test_werkzeug_image_meldet_sich_bei_docker_hub_ab_bevor_buildx_startet():
    _logout_vor_buildx(WERKZEUG_ACTION, _lade(WERKZEUG_ACTION)["runs"]["steps"])


def test_wochenlauf_teilt_in_shards_und_fasst_zusammen():
    # Ticket #45: ein Job lief über das Zeitlimit; die Positivliste läuft als Matrix, die Berichte werden zusammengeführt.
    jobs = _lade(WOCHENLAUF)["jobs"]

    assert set(jobs) == {"planen", "shards", "zusammenfassen"}
    assert jobs["shards"]["needs"] == "planen"
    assert jobs["shards"]["strategy"]["fail-fast"] is False
    assert jobs["shards"]["timeout-minutes"] == 120
    assert jobs["zusammenfassen"]["needs"] == ["planen", "shards"]
    assert "always()" in jobs["zusammenfassen"]["if"]


def test_wochenlauf_ist_nicht_Teil_von_ci_ok():
    needs = _lade(CI)["jobs"]["ci-ok"].get("needs", [])

    assert not any("mutation" in n for n in needs)
