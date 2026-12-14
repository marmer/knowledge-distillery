"""Coverage-Berichte von `./brain test --coverage` und `./brain test --host --coverage` (#432).

Jeder Test arbeitet auf einer Kopie des Launchers in einem Temp-Ordner mit winzigem Mini-Repo; geprueft
werden nur Dateien und Format am festen Ort `.brain/coverage/` (der Vertrag zu SonarCloud):
Node: `.brain/coverage/node/lcov.info` (lcov), pytest: `.brain/coverage/python/coverage.xml` (Cobertura-XML).
Ohne Flag entsteht kein Bericht.
"""

from __future__ import annotations

import fcntl
import os
import shutil
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

from tests.support import ROOT

NODE_BERICHT = Path(".brain/coverage/node/lcov.info")
PYTHON_BERICHT = Path(".brain/coverage/python/coverage.xml")

# Fake-node: Typecheck und Stil (cli.ts) gelingen; der Testaufruf laeuft mit dem echten node.
NODE_WRAPPER = """#!/bin/sh
case " $* " in
  *" --test "*) exec "$BRAIN_TEST_ECHTER_NODE" "$@" ;;
esac
exit 0
"""


def _env(tmp_path: Path, **extra: str) -> dict[str, str]:
    env = {
        k: v
        for k, v in os.environ.items()
        if k
        not in ("BRAIN_IM_CONTAINER", "BRAIN_WURZEL", "BRAIN_TEST_WORKER", "BRAIN_KEINE_COMPLETION")
    }
    env.update(
        HOME=str(tmp_path / "home"),
        XDG_DATA_HOME=str(tmp_path / "daten"),
        BRAIN_KEINE_COMPLETION="1",
        **extra,
    )
    return env


def _mini_repo(tmp_path: Path) -> Path:
    repo = tmp_path / "repo"
    (repo / "llm-wiki" / "src").mkdir(parents=True)
    (repo / "llm-wiki" / "test").mkdir(parents=True)
    (repo / "tests").mkdir()
    shutil.copy2(ROOT / "brain", repo / "brain")
    (repo / "llm-wiki" / "src" / "modul.ts").write_text(
        "export function zwei(): number {\n  return 2;\n}\n", encoding="utf-8"
    )
    (repo / "llm-wiki" / "test" / "modul.test.ts").write_text(
        'import { test } from "node:test";\nimport assert from "node:assert";\n'
        'import { zwei } from "../src/modul.ts";\n'
        'test("zwei", () => { assert.equal(zwei(), 2); });\n',
        encoding="utf-8",
    )
    (repo / "tests" / "test_klein.py").write_text(
        "def test_klein() -> None:\n    assert 1 + 1 == 2\n", encoding="utf-8"
    )
    return repo


def _node_lauf(tmp_path: Path, repo: Path, *args: str) -> subprocess.CompletedProcess[str]:
    echter_node = shutil.which("node")
    if echter_node is None:
        pytest.skip("kein node auf dem Rechner")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir(exist_ok=True)
    wrapper = bin_dir / "node"
    wrapper.write_text(NODE_WRAPPER, encoding="utf-8")
    wrapper.chmod(0o755)
    env = _env(
        tmp_path,
        BRAIN_IM_CONTAINER="1",
        BRAIN_TEST_ECHTER_NODE=echter_node,
        PATH=f"{bin_dir}{os.pathsep}{os.environ.get('PATH', '')}",
    )
    return subprocess.run(
        [str(repo / "brain"), "test", *args],
        cwd=repo,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )


def test_node_coverage_schreibt_lcov_am_festen_ort(tmp_path: Path) -> None:
    repo = _mini_repo(tmp_path)
    r = _node_lauf(tmp_path, repo, "--coverage")
    assert r.returncode == 0, r.stdout + r.stderr
    bericht = repo / NODE_BERICHT
    assert bericht.is_file(), r.stdout + r.stderr
    zeilen = bericht.read_text(encoding="utf-8").splitlines()
    assert zeilen[0] == "TN:"
    assert any(z.startswith("SF:") and z.endswith("llm-wiki/src/modul.ts") for z in zeilen)
    assert "end_of_record" in zeilen
    assert any(z.startswith("DA:") for z in zeilen)


def test_node_coverage_zeigt_weiter_die_testausgabe_in_der_konsole(tmp_path: Path) -> None:
    repo = _mini_repo(tmp_path)
    r = _node_lauf(tmp_path, repo, "--coverage")
    assert "zwei" in r.stdout, r.stdout


def test_node_ohne_coverage_schreibt_keinen_bericht(tmp_path: Path) -> None:
    repo = _mini_repo(tmp_path)
    r = _node_lauf(tmp_path, repo)
    assert r.returncode == 0, r.stdout + r.stderr
    assert not (repo / ".brain" / "coverage").exists()


def _host_venv() -> Path:
    venv = ROOT / ".brain" / "host-venv"
    if not (venv / "bin" / "python").is_file():
        pytest.skip("keine Host-venv (./brain test --host legt sie an)")
    return venv


def _host_lauf(tmp_path: Path, *args: str) -> tuple[Path, subprocess.CompletedProcess[str]]:
    venv = _host_venv()
    repo = _mini_repo(tmp_path)
    (repo / ".brain").mkdir()
    (repo / ".brain" / "host-venv").symlink_to(venv)
    sperre = ROOT / ".brain" / "coverage-test.lock"
    with sperre.open("w") as f:
        # Ein Lauf auf einmal: Der erste kann pytest-cov in die gemeinsame venv nachinstallieren.
        fcntl.flock(f, fcntl.LOCK_EX)
        r = subprocess.run(
            [str(repo / "brain"), "test", "--host", *args],
            cwd=repo,
            env=_env(tmp_path, BRAIN_TEST_WORKER="1"),
            capture_output=True,
            text=True,
            timeout=300,
            check=False,
        )
    return repo, r


def test_host_coverage_schreibt_cobertura_xml_am_festen_ort(tmp_path: Path) -> None:
    repo, r = _host_lauf(tmp_path, "--coverage")
    assert r.returncode == 0, r.stdout + r.stderr
    bericht = repo / PYTHON_BERICHT
    assert bericht.is_file(), r.stdout + r.stderr
    wurzel = ET.parse(bericht).getroot()
    assert wurzel.tag == "coverage"
    assert float(wurzel.attrib["line-rate"]) > 0
    namen = [k.attrib["filename"] for k in wurzel.iter("class")]
    assert "tests/test_klein.py" in namen, namen
    assert not (repo / ".coverage").exists(), "Datendatei gehoert in den Berichtsordner"


def test_host_ohne_coverage_schreibt_keinen_bericht(tmp_path: Path) -> None:
    repo, r = _host_lauf(tmp_path)
    assert r.returncode == 0, r.stdout + r.stderr
    assert not (repo / ".brain" / "coverage").exists()
    assert not (repo / "coverage.xml").exists()
