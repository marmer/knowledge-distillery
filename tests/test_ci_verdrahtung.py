"""Verdrahtung der Gate-Pipeline (Ticket #95, Spec #20).

Die Image-Jobs sind wieder eingeschaltet: images (ci.yml) baut die Images ohne Push, publish (publish.yml)
veröffentlicht sie nach GHCR. Die Runner sind mit einem Docker-Hub-Konto angemeldet, das Docker Hub ablehnt
(`incorrect username or password`, `toomanyrequests`). Jeder Job, der Buildx einrichtet oder Basis-Images zieht,
wählt deshalb vorher über die Aktion `docker-hub-weg` den Weg (Anmeldung des Runners, Spiegel, sonst
`docker logout`; ADR 0010). Diese Tests halten fest:
- images und publish sind eingeschaltet (keine Abschaltung mit if: false), images mit dem Änderungs-Gating;
- jeder Job mit Buildx wählt den Docker-Hub-Weg vor dem ersten Build, und nur die Aktion ruft Buildx und logout auf;
- ci-ok nimmt übersprungene Jobs an, lässt aber echte Fehler rot werden.
"""

from __future__ import annotations

import json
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
MUTATION_PR = WORKFLOWS / "mutation.yml"
ZUORDNUNG = ROOT / "llm-wiki" / "test-stryker-mapping.json"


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


HUB_WEG = "./.github/actions/docker-hub-weg"


def _hub_weg_vor_build(datei, schritte) -> None:
    weg = next(i for i, s in enumerate(schritte) if s.get("uses") == HUB_WEG)
    build = next(
        i
        for i, s in enumerate(schritte)
        if "build-push-action" in s.get("uses", "") or "docker build" in s.get("run", "")
    )

    assert weg < build, (
        f"der Docker-Hub-Weg muss in {datei.name} vor dem ersten Build gewählt werden"
    )


def _schritte_aller_jobs(datei) -> list[dict]:
    daten = _lade(datei)
    if "jobs" not in daten:
        return daten["runs"]["steps"]
    return [s for job in daten["jobs"].values() for s in job.get("steps", [])]


def test_nur_die_aktion_meldet_ab_und_richtet_buildx_ein():
    # Jeder Schritt wird einzeln geprüft (nicht der Rohtext: Kommentare nennen die Befehle auch).
    for datei in (CI, PUBLISH, IMAGE_SCAN, WERKZEUG_ACTION):
        for schritt in _schritte_aller_jobs(datei):
            assert "docker logout" not in schritt.get("run", ""), (
                f"{datei.name}: Abmeldung gehört zur Aktion"
            )
            assert "setup-buildx-action" not in schritt.get("uses", ""), (
                f"{datei.name}: Buildx gehört zur Aktion"
            )


def test_images_waehlt_den_docker_hub_weg_vor_dem_build():
    _hub_weg_vor_build(CI, _lade(CI)["jobs"]["images"]["steps"])


def test_publish_waehlt_den_docker_hub_weg_vor_dem_build():
    _hub_weg_vor_build(PUBLISH, _lade(PUBLISH)["jobs"]["publish"]["steps"])


def test_ci_ok_hat_die_image_jobs_weiterhin_als_abhaengigkeit():
    needs = _lade(CI)["jobs"]["ci-ok"]["needs"]

    assert {"images", "image-scan"} <= set(needs)


def test_image_scan_bleibt_aktiv_und_ist_nicht_abgeschaltet():
    job = _lade(CI)["jobs"]["image-scan"]

    assert job.get("if") == "needs.changes.outputs.voll == 'true'"


def test_image_scan_waehlt_den_docker_hub_weg_vor_dem_build():
    _hub_weg_vor_build(IMAGE_SCAN, _lade(IMAGE_SCAN)["jobs"]["images"]["steps"])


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


BAUT_IMAGES = ("build-push-action", "werkzeug-image")


def test_veroeffentlichung_baut_nur_linux_amd64_ohne_qemu():
    # ADR 0010, Nachtrag Ticket #86: arm64 wird vorerst nicht angeboten; die Veröffentlichung baut nur linux/amd64.
    schritte = _lade(PUBLISH)["jobs"]["publish"]["steps"]

    assert not any("setup-qemu-action" in s.get("uses", "") for s in schritte), "kein QEMU mehr"
    baut = [s for s in schritte if "build-push-action" in s.get("uses", "")]
    assert [s["with"]["platforms"] for s in baut] == ["linux/amd64"]


def test_kein_arm64_und_kein_qemu_in_workflows_und_aktionen():
    dateien = [*WORKFLOWS.glob("*.yml"), *(ROOT / ".github" / "actions").glob("*/*")]
    for datei in dateien:
        text = datei.read_text(encoding="utf-8")
        assert "linux/arm64" not in text, (
            f"{datei.name}: arm64 ist nicht mehr Teil der Veröffentlichung"
        )
        assert "setup-qemu" not in text, (
            f"{datei.name}: QEMU ist nicht mehr Teil der Veröffentlichung"
        )


def test_jeder_job_der_images_baut_waehlt_den_docker_hub_weg_vorher():
    # Alle Workflows: die Aktion werkzeug-image setzt Buildx voraus, die Aktion docker-hub-weg richtet es ein.
    gefunden = 0
    for datei in sorted(WORKFLOWS.glob("*.yml")):
        for job in _lade(datei).get("jobs", {}).values():
            schritte = job.get("steps", [])
            baut = [
                i
                for i, s in enumerate(schritte)
                if any(b in s.get("uses", "") for b in BAUT_IMAGES)
            ]
            if not baut:
                continue
            gefunden += 1
            weg = next((i for i, s in enumerate(schritte) if s.get("uses") == HUB_WEG), None)
            assert weg is not None and weg < baut[0], (
                f"{datei.name}: Job baut Images ohne vorherige Wahl des Weges"
            )
    # ci: tests, host, images; image-scan: images; sonar; mutation; mutation-wochenlauf: drei Jobs; publish.
    assert gefunden == 10, "die Suche muss alle Image-Jobs finden"


def test_wochenlauf_teilt_in_shards_und_fasst_zusammen():
    # Ticket #45: ein Job lief über das Zeitlimit; die Positivliste läuft als Matrix, die Berichte werden zusammengeführt.
    jobs = _lade(WOCHENLAUF)["jobs"]

    assert set(jobs) == {"planen", "shards", "zusammenfassen"}
    assert jobs["shards"]["needs"] == "planen"
    assert jobs["shards"]["strategy"]["fail-fast"] is False
    assert jobs["shards"]["timeout-minutes"] == 240
    assert jobs["zusammenfassen"]["needs"] == ["planen", "shards"]
    assert "always()" in jobs["zusammenfassen"]["if"]


def test_wochenlauf_nimmt_per_hand_eine_dateiliste_und_plant_je_datei():
    # Ticket #121: gezielter Lauf für geänderte Dateien. Die Eingabe läuft nur über env, nie über ${{ }} im Skript.
    workflow = _lade(WOCHENLAUF)
    eingabe = workflow[True]["workflow_dispatch"]["inputs"]["dateien"]
    planen = workflow["jobs"]["planen"]

    assert eingabe["type"] == "string"
    assert eingabe["required"] is False
    assert eingabe["default"] == ""
    plan = next(s for s in planen["steps"] if s.get("id") == "plan")
    assert plan["env"]["DATEIEN"] == "${{ inputs.dateien }}"
    assert "--plan-dateien" in plan["run"]
    for job in workflow["jobs"].values():
        for schritt in job["steps"]:
            assert "inputs." not in schritt.get("run", ""), schritt.get("name")


def test_wochenlauf_ist_nicht_Teil_von_ci_ok():
    needs = _lade(CI)["jobs"]["ci-ok"].get("needs", [])

    assert not any("mutation" in n for n in needs)


def test_mutation_pr_loest_nur_bei_positivlisten_pfaden_aus():
    # ADR 0011, Punkt 7: Zuordnung und Stryker-Konfiguration lösen keinen PR-Lauf aus. Ohne geänderte Quelldatei
    # gäbe es nichts zu mutieren; der Lauf wäre grün, ohne etwas gemessen zu haben.
    pfade = _lade(MUTATION_PR)[True]["pull_request"]["paths"]
    bereiche = json.loads(ZUORDNUNG.read_text(encoding="utf-8"))["bereiche"]
    kerne = [p.removesuffix("/**") for p in pfade]

    for kern in kerne:
        assert any(
            kern == f"llm-wiki/{b}" or kern.startswith(f"llm-wiki/{b}/") for b in bereiche
        ), kern
    for bereich in bereiche:
        assert any(
            k == f"llm-wiki/{bereich}" or k.startswith(f"llm-wiki/{bereich}/") for k in kerne
        ), bereich
    assert "llm-wiki/test-stryker-mapping.json" not in pfade
    assert "llm-wiki/stryker.config.mjs" not in pfade


def test_mutation_pr_cache_bindet_zuordnung_und_konfiguration():
    # Ticket #164: Der Stand des letzten Laufs gilt nur für dieselbe Zuordnung und Stryker-Konfiguration.
    schritte = _lade(MUTATION_PR)["jobs"]["mutation"]["steps"]
    cache = next(s for s in schritte if s.get("uses", "").startswith("actions/cache@"))["with"]
    hash_ausdruck = (
        "${{ hashFiles('llm-wiki/test-stryker-mapping.json', 'llm-wiki/stryker.config.mjs') }}"
    )

    assert cache["key"].startswith(f"stryker-inkrementell-{hash_ausdruck}-")
    assert cache["restore-keys"] == f"stryker-inkrementell-{hash_ausdruck}-"


def _schritt(schritte, teil_des_namens):
    return next(s for s in schritte if teil_des_namens in s.get("name", ""))


def test_wochenlauf_laeuft_je_datei_unter_zeitlimit_und_meldet_immer():
    # Ticket #168: je Datei ein eigenes Zeitlimit; eine hängende Datei ist nur ein Fund, der Shard läuft weiter.
    schritte = _lade(WOCHENLAUF)["jobs"]["shards"]["steps"]
    lauf = _schritt(schritte, "je Datei mit Zeitlimit")
    hochladen = _schritt(schritte, "Bericht des Shards als Artifact")

    assert lauf["env"]["ZEITLIMIT"] == "1800"
    assert "timeout --kill-after=60" in lauf["run"]
    assert "--aus" not in lauf["run"]
    assert hochladen["if"] == "always()"


def test_wochenlauf_laeuft_monatlich_voll_und_wochentlich_inkrementell():
    workflow = _lade(WOCHENLAUF)
    crons = [eintrag["cron"] for eintrag in workflow[True]["schedule"]]
    voll = workflow[True]["workflow_dispatch"]["inputs"]["voll"]

    assert crons == ["17 3 * * 0", "17 3 1 * *"]
    assert voll["type"] == "boolean"
    assert voll["default"] is False


def test_wochenlauf_cache_stellt_nur_bei_zuordnung_konfiguration_und_lockfile_wieder_her():
    # Quellen und Tests gehören nicht in den Wiederherstellungs-Schlüssel: Stryker erkennt ihre Änderungen selbst.
    schritte = _lade(WOCHENLAUF)["jobs"]["shards"]["steps"]
    holen = _schritt(schritte, "Zwischenstand des Shards holen")["with"]
    speichern = _schritt(schritte, "Zwischenstand des Shards speichern")
    praefix = (
        "stryker-wochen-${{ hashFiles('llm-wiki/test-stryker-mapping.json', "
        "'llm-wiki/stryker.config.mjs', 'llm-wiki/package-lock.json') }}-shard-"
    )
    nummer = "${{ matrix.shard.nr }}"

    assert holen["restore-keys"] == praefix + nummer + "-"
    assert holen["key"].startswith(praefix + nummer + "-")
    assert speichern["with"]["key"].startswith(praefix + nummer + "-")
    assert "llm-wiki/src" not in holen["restore-keys"]
    assert "llm-wiki/test/" not in holen["restore-keys"]


ISSUER = "https://token.actions.githubusercontent.com"
PRED_PROVENANCE = "https://slsa.dev/provenance/v1"
PRED_SBOM = "https://cyclonedx.org/bom"


def _publish_schritte() -> list[dict]:
    return _lade(PUBLISH)["jobs"]["publish"]["steps"]


def _ist_signatur(schritt: dict) -> bool:
    return "cosign sign " in schritt.get("run", "")


def _ist_attestation(schritt: dict) -> bool:
    uses = schritt.get("uses", "")
    return "attest-build-provenance" in uses or uses.startswith("actions/attest@")


def _ist_pruefung(schritt: dict) -> bool:
    return "cosign verify" in schritt.get("run", "")


def test_publish_prueft_signatur_und_attestationen_nach_dem_erzeugen():
    schritte = _publish_schritte()
    signiert = next(i for i, s in enumerate(schritte) if _ist_signatur(s))
    attestiert = [i for i, s in enumerate(schritte) if _ist_attestation(s)]
    geprueft = [i for i, s in enumerate(schritte) if _ist_pruefung(s)]

    assert len(geprueft) == 3, "Signatur, Provenance und SBOM-Attestation je einmal prüfen"
    assert all(g > signiert for g in geprueft)
    assert all(g > max(attestiert) for g in geprueft)


def test_publish_prueft_je_art_die_richtige_bescheinigung():
    pruefungen = [s["run"] for s in _publish_schritte() if _ist_pruefung(s)]

    assert sum("cosign verify " in r for r in pruefungen) == 1, "eine Signaturprüfung"
    assert sum(f"--type {PRED_PROVENANCE}" in r for r in pruefungen) == 1
    assert sum(f"--type {PRED_SBOM}" in r for r in pruefungen) == 1
    assert all("cosign verify-attestation" in r for r in pruefungen if "--type" in r)


def _pruefschritte() -> list[dict]:
    schritte = [s for s in _publish_schritte() if _ist_pruefung(s)]
    assert len(schritte) == 3, "Signatur, Provenance und SBOM-Attestation je einmal prüfen"
    return schritte


def test_publish_prueft_gegen_das_digest_des_gebauten_images():
    for schritt in _pruefschritte():
        assert schritt["env"]["IMAGE"] == "${{ steps.ziel.outputs.image }}"
        assert schritt["env"]["DIGEST"] == "${{ steps.build.outputs.digest }}"
        assert '"$IMAGE@$DIGEST"' in schritt["run"]


def test_publish_verlangt_festen_issuer_und_die_identitaet_dieses_laufs():
    for schritt in _pruefschritte():
        run = schritt["run"]

        assert f"--certificate-oidc-issuer {ISSUER}" in run
        assert "--certificate-identity-regexp" not in run
        assert '--certificate-identity "$IDENTITAET"' in run
        assert schritt["env"]["IDENTITAET"] == "https://github.com/${{ github.workflow_ref }}"


def test_publish_schreibt_attestationen_nicht_ins_log():
    # Die CycloneDX-Attestation ist mehrere MB groß; ihre Ausgabe ins Log hat einen Lauf dauerhaft hängen lassen.
    # Der Exit-Code entscheidet, nicht die Ausgabe (die Attestationen liegen in der Registry).
    attestationen = [s for s in _pruefschritte() if "verify-attestation" in s["run"]]

    assert len(attestationen) == 2
    for schritt in attestationen:
        assert schritt["run"].rstrip().endswith("> /dev/null"), schritt["name"]


def test_publish_prueft_ohne_ausweg_bei_fehlschlag():
    job = _lade(PUBLISH)["jobs"]["publish"]
    schritte = job["steps"]

    assert not any("continue-on-error" in s for s in schritte)
    assert not any("|| true" in s.get("run", "") for s in schritte)
    assert not any("continue-on-error" in str(v) for v in job.values())


def test_readme_nennt_die_pruefbefehle_mit_issuer_und_workflow_datei():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")

    assert "cosign verify " in readme
    assert "cosign verify-attestation" in readme
    assert f"--certificate-oidc-issuer {ISSUER}" in readme
    assert f"--type {PRED_PROVENANCE}" in readme
    assert f"--type {PRED_SBOM}" in readme
    assert "--certificate-identity-regexp" in readme
    assert r"\.github/workflows/publish\.yml@refs/" in readme
