"""Verdrahtung der Gate-Pipeline (Ticket #95, Spec #20).

Vorübergehend sind der Bau-Job images (ci.yml) und der Publish-Job (publish.yml) abgeschaltet, weil die
Runner sich bei Docker Hub nicht anmelden können. image-scan bleibt aktiv: der Scan ist ein Sicherheits-Gate
und läuft ohne Docker-Hub-Anmeldung. Diese Tests halten fest:
- die Abschaltung ist markiert und verweist auf #95 (der Rückbau steht im Ticket);
- image-scan bleibt aktiv und meldet sich vor Buildx bei Docker Hub ab;
- ci-ok nimmt übersprungene Jobs an, lässt aber echte Fehler rot werden;
- der Schritt docker logout läuft vor Buildx, damit tests, host und sonar anonym ziehen.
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
TICKET = "#95"


def _lade(pfad):
    return yaml.safe_load(pfad.read_text(encoding="utf-8"))


def _zeilen(pfad) -> list[str]:
    return pfad.read_text(encoding="utf-8").splitlines()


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


@pytest.mark.parametrize(("pfad", "job"), [(CI, "images"), (PUBLISH, "publish")])
def test_abgeschaltete_image_jobs_sind_mit_ticket_markiert(pfad, job):
    zeilen = _zeilen(pfad)
    kopf = next(i for i, z in enumerate(zeilen) if z.startswith(f"  {job}:"))
    bedingung = next(i for i in range(kopf, len(zeilen)) if zeilen[i].strip().startswith("if:"))

    assert _lade(pfad)["jobs"][job].get("if") is False, (
        f"{job} ist nicht mit if: false abgeschaltet"
    )
    kommentar = "\n".join(zeilen[kopf:bedingung])
    assert TICKET in kommentar, f"Kommentar oberhalb von {job} nennt das Ticket {TICKET} nicht"


def test_ci_ok_hat_die_image_jobs_weiterhin_als_abhaengigkeit():
    needs = _lade(CI)["jobs"]["ci-ok"]["needs"]

    assert {"images", "image-scan"} <= set(needs)


def test_image_scan_bleibt_aktiv_und_ist_nicht_abgeschaltet():
    job = _lade(CI)["jobs"]["image-scan"]

    assert job.get("if") == "needs.changes.outputs.voll == 'true'"


def test_image_scan_meldet_sich_vor_buildx_bei_docker_hub_ab():
    schritte = _lade(IMAGE_SCAN)["jobs"]["images"]["steps"]
    logout = next(i for i, s in enumerate(schritte) if "docker logout" in s.get("run", ""))
    buildx = next(i for i, s in enumerate(schritte) if "setup-buildx-action" in s.get("uses", ""))

    assert logout < buildx
    zeilen = _zeilen(IMAGE_SCAN)
    stelle = next(i for i, z in enumerate(zeilen) if "docker logout" in z)
    assert TICKET in "\n".join(zeilen[max(0, stelle - 6) : stelle])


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
    schritte = _lade(WERKZEUG_ACTION)["runs"]["steps"]
    logout = next(i for i, s in enumerate(schritte) if "docker logout" in s.get("run", ""))
    buildx = next(i for i, s in enumerate(schritte) if "setup-buildx-action" in s.get("uses", ""))

    assert logout < buildx
    zeilen = _zeilen(WERKZEUG_ACTION)
    stelle = next(i for i, z in enumerate(zeilen) if "docker logout" in z)
    assert TICKET in "\n".join(zeilen[max(0, stelle - 6) : stelle])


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
