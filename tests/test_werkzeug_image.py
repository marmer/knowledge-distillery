"""Werkzeug-Image: TypeScript nur in der Test-Stufe (Ticket #67).

Das Laufzeit-Image ist die letzte Stufe von llm-wiki/Dockerfile und damit das Standard-Target
(ci.yml, image-scan.yml und publish.yml bauen ohne --target). Es enthält den TypeScript-Compiler nicht;
./brain test und ./brain typecheck laufen in der Stufe test, die ihn trägt. Die statischen Prüfungen
laufen immer, die Image-Prüfungen brauchen Docker und werden sonst sichtbar als "nicht geprueft"
übersprungen (wie in test_brain_ui_image.py).
"""

from __future__ import annotations

import json
import re
import subprocess
import uuid
from collections.abc import Iterator

import pytest

from tests.support import ROOT
from tests.test_brain_ui_image import DOCKER_STATE

WERKZEUG = ROOT / "llm-wiki"


def _dockerfile() -> str:
    return (WERKZEUG / "Dockerfile").read_text(encoding="utf-8")


def _letzte_stufe() -> str:
    # Ohne --target baut Docker die letzte Stufe; `FROM <image> AS <name>` trägt den Namen.
    stufen = re.findall(r"^FROM\s+\S+(?:\s+AS\s+(\S+))?\s*$", _dockerfile(), re.MULTILINE)
    return stufen[-1] or ""


def test_typescript_ist_auf_die_stabile_linie_gepinnt() -> None:
    manifest = json.loads((WERKZEUG / "package.json").read_text(encoding="utf-8"))
    lock = json.loads((WERKZEUG / "package-lock.json").read_text(encoding="utf-8"))

    assert manifest["devDependencies"]["typescript"] == "7.0.2"
    assert lock["packages"]["node_modules/typescript"]["version"] == "7.0.2"


def test_letzte_stufe_ist_das_laufzeit_image() -> None:
    assert _letzte_stufe() == "werkzeug"


needs_docker = pytest.mark.skipif(DOCKER_STATE != "bereit", reason=f"Docker: {DOCKER_STATE}")


def _baue(tag: str, stufe: str | None) -> None:
    befehl = ["docker", "build", "--quiet", "--tag", tag]
    if stufe is not None:
        befehl += ["--target", stufe]
    subprocess.run([*befehl, str(WERKZEUG)], check=True, capture_output=True)


def _im_container(tag: str, skript: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["docker", "run", "--rm", "--entrypoint", "sh", tag, "-c", skript],
        capture_output=True,
        text=True,
        check=False,
    )


@pytest.fixture
def abbild_tag() -> Iterator[str]:
    tag = f"llm-wiki-pruefung:{uuid.uuid4().hex[:12]}"
    yield tag
    subprocess.run(["docker", "image", "rm", "--force", tag], capture_output=True, check=False)


@needs_docker
def test_laufzeit_image_enthaelt_keinen_typescript_compiler(abbild_tag: str) -> None:
    _baue(abbild_tag, None)

    r = _im_container(
        abbild_tag,
        "test ! -e /werkzeug/node_modules/typescript && test ! -e /werkzeug/node_modules/.bin/tsc"
        " && test ! -e /werkzeug/node_modules/@typescript",
    )

    assert r.returncode == 0, r.stderr


@needs_docker
def test_laufzeit_image_fuehrt_die_werkzeug_befehle_ohne_typescript_aus(abbild_tag: str) -> None:
    _baue(abbild_tag, None)

    r = _im_container(abbild_tag, "ruff --version && node --version")

    assert r.returncode == 0, r.stderr


@needs_docker
def test_test_stufe_enthaelt_den_typecheck_compiler(abbild_tag: str) -> None:
    _baue(abbild_tag, "test")

    r = _im_container(abbild_tag, "/werkzeug/node_modules/.bin/tsc --version")

    assert r.returncode == 0, r.stderr
