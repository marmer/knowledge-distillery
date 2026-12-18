"""Completion von ./brain (Host-Haelfte installiert sie, ohne Docker, ohne echtes Home).

Alle Aufrufe laufen mit eigenem HOME und XDG_DATA_HOME in Temp-Ordnern und einem docker-Fake, der bei
jedem Aufruf fehlschlaegt: Installation und Vervollstaendigung starten nie einen Container.
"""

from __future__ import annotations

import os
import re
import subprocess
from pathlib import Path

import pytest

from tests.support import ROOT

BRAIN = ROOT / "brain"
SKRIPT = ROOT / "llm-wiki" / "launcher" / "brain-completion.bash"
MELDUNG = "Completion installiert"
AKTUALISIERT = "Completion aktualisiert"
FEHLT = "Paket bash-completion fehlt"


@pytest.fixture
def umgebung(tmp_path: Path) -> dict[str, str]:
    docker = tmp_path / "docker-fake"
    marke = tmp_path / "docker-aufgerufen"
    docker.write_text(f"#!/bin/sh\ntouch {marke}\nexit 1\n", encoding="utf-8")
    docker.chmod(0o755)
    env = {
        k: v
        for k, v in os.environ.items()
        if k
        not in ("BRAIN_IM_CONTAINER", "BRAIN_WURZEL", "BRAIN_KEINE_COMPLETION", "BRAIN_TEST_WORKER")
    }
    env.update(
        HOME=str(tmp_path / "home"),
        XDG_DATA_HOME=str(tmp_path / "daten"),
        BRAIN_DOCKER=str(docker),
        BRAIN_REGISTRY=str(tmp_path / "registry.json"),
    )
    return env


def _ziel(env: dict[str, str]) -> Path:
    return Path(env["XDG_DATA_HOME"]) / "bash-completion" / "completions" / "brain"


def _brain(env: dict[str, str], *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [str(BRAIN), *args],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )


def _kandidaten(
    env: dict[str, str], worte: list[str], skript: Path | None = None, cwd: Path | None = None
) -> list[str]:
    """Quellt das Skript und ruft die Completion mit gesetzten COMP_WORDS auf (keine interaktive Shell)."""
    wort_liste = " ".join(f"'{w}'" for w in worte)
    cmd = (
        f"source '{skript or SKRIPT}'; COMP_WORDS=({wort_liste}); COMP_CWORD={len(worte) - 1}; "
        "_brain_completion; printf '%s\\n' \"${COMPREPLY[@]}\""
    )
    r = subprocess.run(
        ["bash", "-c", cmd],
        env=env,
        capture_output=True,
        text=True,
        timeout=30,
        check=True,
        cwd=cwd,
    )
    return r.stdout.split()


def test_erster_aufruf_installiert_und_meldet_einmal(umgebung: dict[str, str]) -> None:
    erst = _brain(umgebung, "stubs")
    assert _ziel(umgebung).read_text() == SKRIPT.read_text()
    assert erst.stderr.count(MELDUNG) == 1
    assert "neuen Shell" in erst.stderr
    assert "rm " in erst.stderr
    assert "BRAIN_KEINE_COMPLETION=1" in erst.stderr

    zweit = _brain(umgebung, "stubs")
    assert MELDUNG not in zweit.stderr


def test_ohne_bash_completion_paket_kommt_ein_hinweis(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    env = {**umgebung, "BRAIN_BASH_COMPLETION_PFAD": str(tmp_path / "gibt-es-nicht")}
    assert FEHLT in _brain(env, "stubs").stderr


def test_mit_bash_completion_paket_kein_hinweis(umgebung: dict[str, str], tmp_path: Path) -> None:
    vorhanden = tmp_path / "bash_completion"
    vorhanden.write_text("")
    env = {**umgebung, "BRAIN_BASH_COMPLETION_PFAD": str(vorhanden)}
    r = _brain(env, "stubs")
    assert MELDUNG in r.stderr
    assert FEHLT not in r.stderr


def _installiere_version(env: dict[str, str], version: int, rest: str = "# alt\n") -> Path:
    ziel = _ziel(env)
    ziel.parent.mkdir(parents=True)
    ziel.write_text(f"# brain-completion-version: {version}\n{rest}")
    return ziel


def _engine_version() -> int:
    return int(SKRIPT.read_text().splitlines()[0].rsplit(": ", 1)[1])


def test_aeltere_version_wird_aktualisiert_und_gemeldet_einmal(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    ziel = _installiere_version(umgebung, _engine_version() - 1)
    env = {**umgebung, "BRAIN_BASH_COMPLETION_PFAD": str(tmp_path / "gibt-es-nicht")}
    erst = _brain(env, "stubs")
    assert ziel.read_text() == SKRIPT.read_text()
    assert erst.stderr.count(AKTUALISIERT) == 1
    assert FEHLT in erst.stderr  # Paket-Hinweis auch beim Aktualisieren
    zweit = _brain(env, "stubs")
    assert AKTUALISIERT not in zweit.stderr
    assert MELDUNG not in zweit.stderr


def test_gleiche_oder_neuere_version_bleibt_unberuehrt(umgebung: dict[str, str]) -> None:
    for version in (_engine_version(), _engine_version() + 5):
        ziel = _installiere_version(umgebung, version, "# lokal\n")
        inhalt = ziel.read_text()
        r = _brain(umgebung, "stubs")
        assert ziel.read_text() == inhalt
        assert AKTUALISIERT not in r.stderr
        assert MELDUNG not in r.stderr
        ziel.unlink()
        ziel.parent.rmdir()
        ziel.parent.parent.rmdir()


def test_brain_keine_completion_verhindert_auch_das_aktualisieren(
    umgebung: dict[str, str],
) -> None:
    ziel = _installiere_version(umgebung, _engine_version() - 1)
    inhalt = ziel.read_text()
    r = _brain({**umgebung, "BRAIN_KEINE_COMPLETION": "1"}, "stubs")
    assert ziel.read_text() == inhalt
    assert AKTUALISIERT not in r.stderr


def test_versionskopfzeile_ist_ganze_zahl() -> None:
    kopf = SKRIPT.read_text().splitlines()[0]
    assert re.fullmatch(r"# brain-completion-version: \d+", kopf)


def test_brain_keine_completion_installiert_nichts(umgebung: dict[str, str]) -> None:
    r = _brain({**umgebung, "BRAIN_KEINE_COMPLETION": "1"}, "stubs")
    assert not _ziel(umgebung).exists()
    assert MELDUNG not in r.stderr


def test_schreibgeschuetztes_ziel_bricht_brain_nicht_ab(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    blockade = tmp_path / "datei"
    blockade.write_text("x")  # XDG_DATA_HOME ist eine Datei: mkdir -p scheitert
    r = _brain({**umgebung, "XDG_DATA_HOME": str(blockade)}, "stubs")
    assert r.returncode == 3, r.stderr  # weiter wie bisher: Docker (Fake) nicht erreichbar
    assert MELDUNG not in r.stderr


def test_completion_startet_keinen_container(umgebung: dict[str, str], tmp_path: Path) -> None:
    _brain(umgebung, "stubs")
    (tmp_path / "docker-aufgerufen").unlink(missing_ok=True)
    assert _kandidaten(umgebung, ["brain", "pru"], _ziel(umgebung)) == ["pruefen"]
    assert not (tmp_path / "docker-aufgerufen").exists()


def test_befehle_und_optionen(umgebung: dict[str, str]) -> None:
    alle = _kandidaten(umgebung, ["brain", ""])
    assert {"skill", "ui", "anlegen", "pruefen", "test"} <= set(alle)
    assert _kandidaten(umgebung, ["brain", "anlegen", "--"]) == [
        "--engine-quelle",
        "--name",
        "--port",
    ]
    assert _kandidaten(umgebung, ["brain", "stil", "--k"]) == ["--korrigieren"]
    assert _kandidaten(umgebung, ["brain", "ui", "x", "--e"]) == ["--env"]
    assert "--extern" in _kandidaten(umgebung, ["brain", "fassungen", "--"])


def test_skript_ist_fuer_brain_und_pfadaufruf_registriert(umgebung: dict[str, str]) -> None:
    r = subprocess.run(
        ["bash", "-c", f"source '{SKRIPT}'; complete -p brain ./brain"],
        env=umgebung,
        capture_output=True,
        text=True,
        timeout=30,
        check=True,
    )
    zeilen = r.stdout.strip().splitlines()
    assert len(zeilen) == 2
    assert all("_brain_completion" in z for z in zeilen)
    assert any(z.endswith(" brain") for z in zeilen)
    assert any(z.endswith(" ./brain") for z in zeilen)


def test_pfadaufruf_wird_vervollstaendigt(umgebung: dict[str, str]) -> None:
    assert _kandidaten(umgebung, ["./brain", "pru"]) == ["pruefen"]


def _skills(ordner: Path, *namen: str) -> Path:
    for n in namen:
        (ordner / n).mkdir(parents=True)
        (ordner / n / "SKILL.md").write_text("---\nname: x\n---\n", encoding="utf-8")
    return ordner


def _brain_mit_engine(
    tmp_path: Path, engine_skills: list[str], eigene: list[str]
) -> tuple[Path, Path]:
    engine = tmp_path / "engine"
    _skills(engine / "llm-wiki" / "skills", *engine_skills)
    brain = tmp_path / "brain-repo"
    (brain / ".brain").mkdir(parents=True)
    (brain / ".brain" / "engine.yaml").write_text(f"typ: pfad\npfad: {engine}\n", encoding="utf-8")
    _skills(brain / ".claude" / "skills", *eigene)
    (brain / "content" / "tief").mkdir(parents=True)
    return engine, brain


def test_skill_liefert_engine_katalog_und_eigene_ohne_duplikate(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    _, brain = _brain_mit_engine(tmp_path, ["a-skill", "b-skill"], ["b-skill", "eigen"])
    (brain / ".claude" / "skills" / "kein-skill").mkdir()  # ohne SKILL.md
    assert sorted(_kandidaten(umgebung, ["brain", "skill", ""], cwd=brain)) == [
        "a-skill",
        "b-skill",
        "eigen",
    ]
    assert _kandidaten(umgebung, ["brain", "skill", "e"], cwd=brain) == ["eigen"]


def test_skill_findet_engine_aus_unterordner(umgebung: dict[str, str], tmp_path: Path) -> None:
    _, brain = _brain_mit_engine(tmp_path, ["a-skill"], ["eigen"])
    assert sorted(
        _kandidaten(umgebung, ["brain", "skill", ""], cwd=brain / "content" / "tief")
    ) == [
        "a-skill",
        "eigen",
    ]


def test_skill_rueckfall_im_engine_repo_ohne_engine_datei(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    repo = tmp_path / "engine-repo"
    _skills(repo / "llm-wiki" / "skills", "x-skill", "y-skill")
    assert _kandidaten(umgebung, ["brain", "skill", ""], cwd=repo) == ["x-skill", "y-skill"]


def test_skill_ohne_engine_und_brain_liefert_nichts(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    leer = tmp_path / "leer"
    leer.mkdir()
    assert _kandidaten(umgebung, ["brain", "skill", ""], cwd=leer) == []


def test_skill_pfade_lassen_sich_per_umgebung_uebersteuern(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    engine = _skills(tmp_path / "e", "e1")
    eigene = _skills(tmp_path / "b", "b1")
    umgebung.update(
        BRAIN_COMPLETION_ENGINE_SKILLS=str(engine), BRAIN_COMPLETION_BRAIN_SKILLS=str(eigene)
    )
    leer = tmp_path / "leer"
    leer.mkdir()
    assert sorted(_kandidaten(umgebung, ["brain", "skill", ""], cwd=leer)) == ["b1", "e1"]


def test_skill_completion_startet_keinen_container(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    _, brain = _brain_mit_engine(tmp_path, ["a-skill"], [])
    _kandidaten(umgebung, ["brain", "skill", ""], cwd=brain)
    assert not (tmp_path / "docker-aufgerufen").exists()


def test_skill_namen_werden_nicht_von_der_shell_ausgewertet(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    arbeit = tmp_path / "arbeit"
    arbeit.mkdir()
    _, brain = _brain_mit_engine(tmp_path, ["a-skill"], [])
    _skills(brain / ".claude" / "skills", "x$(touch MARKE)")
    _kandidaten(umgebung, ["brain", "skill", ""], cwd=brain)
    assert not (brain / "MARKE").exists()
    assert not (arbeit / "MARKE").exists()


def _registry(env: dict[str, str], *namen: str) -> None:
    eintraege = ",\n".join(
        f'    {{\n      "name": "{n}",\n      "wurzel": "/tmp/{n}"\n    }}' for n in namen
    )
    Path(env["BRAIN_REGISTRY"]).write_text(
        f'{{\n  "version": 1,\n  "brains": [\n{eintraege}\n  ]\n}}\n', encoding="utf-8"
    )


def test_ui_namen_werden_nicht_von_der_shell_ausgewertet(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    arbeit = tmp_path / "arbeit"
    arbeit.mkdir()
    _registry(umgebung, "alpha", "$(touch MARKE)")
    assert _kandidaten(umgebung, ["brain", "ui", "al"], cwd=arbeit) == ["alpha"]
    _kandidaten(umgebung, ["brain", "ui", ""], cwd=arbeit)
    assert not (arbeit / "MARKE").exists()


def test_ui_ohne_registry_liefert_nichts(umgebung: dict[str, str], tmp_path: Path) -> None:
    assert _kandidaten(umgebung, ["brain", "ui", ""], cwd=tmp_path) == []
    _registry(umgebung)
    assert _kandidaten(umgebung, ["brain", "ui", ""], cwd=tmp_path) == []


def test_ui_nutzt_nutzer_registry_ohne_brain_registry(
    umgebung: dict[str, str], tmp_path: Path
) -> None:
    del umgebung["BRAIN_REGISTRY"]
    umgebung["XDG_CONFIG_HOME"] = str(tmp_path / "konfig")
    ziel = tmp_path / "konfig" / "brain-engine"
    ziel.mkdir(parents=True)
    umgebung["BRAIN_REGISTRY"] = str(ziel / "registry.json")
    _registry(umgebung, "beta")
    del umgebung["BRAIN_REGISTRY"]
    assert _kandidaten(umgebung, ["brain", "ui", ""], cwd=tmp_path) == ["beta"]


def test_anlegen_vervollstaendigt_pfade(umgebung: dict[str, str], tmp_path: Path) -> None:
    (tmp_path / "zielordner").mkdir()
    assert _kandidaten(umgebung, ["brain", "anlegen", "zielo"], cwd=tmp_path) == ["zielordner"]


def test_ui_completion_startet_keinen_container(umgebung: dict[str, str], tmp_path: Path) -> None:
    _registry(umgebung, "alpha")
    _kandidaten(umgebung, ["brain", "ui", ""], cwd=tmp_path)
    assert not (tmp_path / "docker-aufgerufen").exists()


@pytest.mark.parametrize("befehl", ["test", "stil", "typecheck"])
def test_entwicklerbefehle_installieren_keine_completion(
    umgebung: dict[str, str], befehl: str
) -> None:
    """test, stil und typecheck (auch via Pre-Commit-Hook) legen die Datei nie an, auch ohne BRAIN_KEINE_COMPLETION."""
    r = _brain(umgebung, befehl)
    assert MELDUNG not in r.stderr
    assert not _ziel(umgebung).exists()


def test_testbefehl_host_laesst_completion_unberuehrt_und_reicht_pytest_argumente_durch(
    umgebung: dict[str, str],
) -> None:
    """`test --host -k <ausdruck>` reicht an pytest durch (hier: nichts ausgewaehlt, Exit 5) und legt nichts an."""
    r = _brain(umgebung, "test", "--host", "-k", "gibt_es_nicht_xyz", "--collect-only", "-q")
    assert r.returncode == 5, r.stdout + r.stderr
    assert not _ziel(umgebung).exists()


def test_testbefehl_host_laeuft_parallel_mit_xdist(umgebung: dict[str, str]) -> None:
    """`test --host` ruft pytest mit `-n 4 --dist load` auf; die Kopfzeile nennt die Worker.

    Nichts ausgewaehlt: pytest endet mit Exit 5, nicht mit einem Fehler (Absturz, Importfehler, Exit 1 bis 4).
    """
    r = _brain(umgebung, "test", "--host", "-k", "gibt_es_nicht_xyz", "-v")
    assert r.returncode == 5, r.stdout + r.stderr
    assert "4 workers" in r.stdout, r.stdout + r.stderr


def test_testbefehl_host_worker_zahl_ueberschreibbar(umgebung: dict[str, str]) -> None:
    umgebung["BRAIN_TEST_WORKER"] = "2"
    r = _brain(umgebung, "test", "--host", "-k", "gibt_es_nicht_xyz", "-v")
    assert r.returncode == 5, r.stdout + r.stderr
    assert "2 workers" in r.stdout, r.stdout + r.stderr
