"""Tests der Wiki-Oberfläche (#217, Spec #215).

Statische Invarianten laufen immer, ohne Docker. Es gibt keine YAML-Bibliothek
im Projekt; die kleinen Dateien werden zeilenweise geprüft. Der Integrationstest
mit echtem Container steht weiter unten und wird ohne Docker sichtbar als
"nicht geprüft" übersprungen (Docker-Skip-Hinweis wie in #180).
"""

from __future__ import annotations

import fcntl
import hashlib
import os
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.request

import pytest

from tests.support import ROOT

UI = ROOT / "brain-ui"
# Das Engine-Repo traegt keine Fachinhalte (ADR 0007): Tests der Oberflaeche nutzen die synthetische Beispiel-Instanz.
BEISPIEL_CONTENT = ROOT / "beispiele" / "leitstand-sued" / "content"


def _dockerfile() -> str:
    return (UI / "Dockerfile").read_text(encoding="utf-8")


def _compose() -> str:
    return (UI / "compose.yaml").read_text(encoding="utf-8")


def test_quartz_version_is_single_pinned_arg() -> None:
    args = [line for line in _dockerfile().splitlines() if line.startswith("ARG ")]
    assert len(args) == 1
    assert re.fullmatch(r"ARG QUARTZ_VERSION=v\d+\.\d+\.\d+", args[0])


def test_node_base_image_is_pinned_to_exact_version() -> None:
    # Quartz verlangt Node >= 22.22; ein beweglicher Tag wie 22-slim ist nicht reproduzierbar.
    # Zusätzlich per Digest gepinnt (OpenSSF PinnedDependenciesID): der Tag allein wandert.
    froms = re.findall(r"^FROM\s+(\S+)\s*$", _dockerfile(), re.MULTILINE)
    assert len(froms) == 1
    match = re.fullmatch(r"node:(\d+)\.(\d+)\.(\d+)(-[a-z0-9]+)?@sha256:[0-9a-f]{64}", froms[0])
    assert match, f"Basisimage nicht auf konkrete Version und Digest gepinnt: {froms[0]}"
    assert tuple(int(part) for part in match.groups()[:3]) >= (22, 22, 0)


def test_readme_explains_restart_after_config_change() -> None:
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert "docker compose -f brain-ui/compose.yaml up --force-recreate" in readme
    assert "quartz.config.yaml" in readme
    assert "Inode" in readme


def test_dockerfile_builds_quartz_inside_image_without_host_files() -> None:
    text = _dockerfile()
    assert not re.search(r"^\s*(COPY|ADD)\b", text, re.MULTILINE)
    assert "quartz.lock.json" not in text
    assert "git clone" in text
    assert "npm ci" in text
    assert "plugin install" in text


def test_compose_has_own_neutral_project_name() -> None:
    names = re.findall(r"^name:\s*(\S+)\s*$", _compose(), re.MULTILINE)
    assert names == ["brain-ui"]


def test_compose_service_is_wiki_ui() -> None:
    assert re.search(r"^services:\n  brain-ui:\n", _compose(), re.MULTILINE)


def test_compose_publishes_only_on_localhost() -> None:
    # Port und Websocket-Port sind je Brain einstellbar (./brain ui), Standardwerte wie bisher.
    lines = re.findall(r"^\s+- \"(127\.0\.0\.1:[^\"]+)\"\s*$", _compose(), re.MULTILINE)
    assert sorted(lines) == [
        "127.0.0.1:${BRAIN_UI_PORT:-39080}:8080",
        "127.0.0.1:${BRAIN_UI_WS_PORT:-3001}:${BRAIN_UI_WS_PORT:-3001}",
    ]
    assert len(re.findall(r"^\s+- \"", _compose(), re.MULTILINE)) == 2, "nur diese beiden Ports"


def test_compose_mounts_content_and_config_read_only() -> None:
    # Inhalt und Konfiguration je Brain einstellbar (./startBrainUI.sh start <name>), immer nur lesend.
    volumes = re.findall(r"^\s+- ([^\s\"]+:[^\s\"]+)\s*$", _compose(), re.MULTILINE)
    assert sorted(volumes) == [
        "${BRAIN_UI_CONFIG:-./quartz.config.yaml}:/usr/src/app/quartz.config.yaml:ro",
        "${BRAIN_UI_CONTENT:-../beispiele/leitstand-sued/content}:/usr/src/app/content:ro",
    ]
    assert all(v.endswith(":ro") for v in volumes)


def test_compose_build_context_is_ui_directory_only() -> None:
    assert re.search(r"^    build:\n      context: \.\n", _compose(), re.MULTILINE)


def _config() -> str:
    return (UI / "quartz.config.yaml").read_text(encoding="utf-8")


def _page_title() -> str:
    # Der Titel gehoert zum Projekt (./brain anlegen setzt ihn neutral auf "Wiki").
    # Beliebige Einrueckung, Wert ohne, mit einfachen oder doppelten Anfuehrungszeichen.
    match = re.search(
        r"""^[ \t]*pageTitle:[ \t]*(?:"([^"\n]+)"|'([^'\n]+)'|([^"'\s][^\n]*?))[ \t]*$""",
        _config(),
        re.MULTILINE,
    )
    assert match, "pageTitle fehlt in quartz.config.yaml"
    return next(group for group in match.groups() if group)


def test_config_extends_default_with_german_locale_and_title() -> None:
    text = _config()
    assert re.search(r"^extends: default\s*$", text, re.MULTILINE)
    assert re.search(r"^  locale: de-DE\s*$", text, re.MULTILINE)
    assert _page_title()


def test_config_resolves_links_as_absolute_paths() -> None:
    text = _config()
    assert re.search(r"^  links:\n    markdownLinkResolution: absolute\s*$", text, re.MULTILINE)


def test_config_shows_the_frontmatter_fields() -> None:
    text = _config()
    assert 'source: "@quartz-community/note-properties"' in text
    block = text.split("includedProperties:", 1)[1]
    fields = re.findall(r"^\s+- (\w+)\s*$", block, re.MULTILINE)
    assert fields == [
        "type",
        "status",
        "evidence",
        "generated",
        "verified",
        "stale_after",
        "superseded_by",
        "vertrauensstufe",
        "okf_version",
    ]


def test_ui_shows_stufe_and_okf_version_from_the_single_sources() -> None:
    # Stufe: abgeleitetes Feld, geschrieben von ./brain aufbereiten (Regel nur in vertrauen.ts).
    schema = (ROOT / "llm-wiki" / "SCHEMA.md").read_text(encoding="utf-8")
    assert "`vertrauensstufe`" in schema
    src = ROOT / "llm-wiki" / "src" / "wiki"
    stufen = (src / "vertrauen.ts").read_text(encoding="utf-8")
    for text in ("ungeprüft", "maschinell bestätigt", "von Menschen geprüft"):
        assert text in stufen
    assert "vertrauensstufe" in stufen
    # Version: steht nur im Kopf der Wurzel-index.md; Oberfläche zeigt Feld und Text "OKF <version>".
    wurzel = (BEISPIEL_CONTENT / "index.md").read_text(encoding="utf-8")
    assert re.search(r'^okf_version: "\d+\.\d+"$', wurzel.split("---")[1], re.MULTILINE)
    assert "OKF ${OKF_VERSION}" in (src / "indizes.ts").read_text(encoding="utf-8")


def test_dockerfile_patches_note_properties_for_readable_objects() -> None:
    # Story 58: Objekte wie generated/verified lesbar statt als JSON (Patch im Image).
    text = _dockerfile()
    assert "@quartz-community/note-properties/dist/" in text
    assert '"index.js", "components/index.js"' in text
    assert "lesbarerWert($1)" in text


def test_instance_name_lives_only_in_config() -> None:
    for name in ("Dockerfile", "compose.yaml"):
        lines = (UI / name).read_text(encoding="utf-8").lower().splitlines()
        code = [line.split("#", 1)[0] for line in lines]
        # Nur die projektspezifischen Woerter des Titels ("Wiki" steckt auch in brain-ui).
        words = [w for w in _page_title().lower().split() if w != "wiki"]
        assert not any(w in line for w in words for line in code), name


# --- Integrationstest mit echtem Container (nur lokal, nicht in der CI) -------

IMAGE = "brain-ui:local"
ABSOLUTE_MD_LINK = re.compile(r"\]\((/[^)#\s]+)\.md\)")


def _docker_state() -> str:
    docker = shutil.which("docker")
    if docker is None:
        return "Docker nicht installiert"
    try:
        version = subprocess.run(
            [docker, "version", "--format", "{{.Server.Version}}"],
            capture_output=True,
            timeout=30,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return "Docker nicht nutzbar"
    return "bereit" if version.returncode == 0 else "Docker-Daemon nicht erreichbar"


DOCKER_STATE = _docker_state()
# Ein Skip heisst "nicht geprueft", nicht "gruen": `pytest -rs` zeigt den Grund.
needs_docker = pytest.mark.skipif(
    DOCKER_STATE != "bereit",
    reason=f"Wiki-Oberflaeche nicht geprueft: {DOCKER_STATE}",
)


def _get(url: str) -> tuple[int, str]:
    try:
        with urllib.request.urlopen(url, timeout=5) as response:
            return response.status, response.read().decode("utf-8")
    except urllib.error.HTTPError as error:
        return error.code, ""
    except (urllib.error.URLError, OSError):
        return 0, ""


def _build_image() -> None:
    subprocess.run(
        ["docker", "compose", "-f", str(UI / "compose.yaml"), "build"],
        check=True,
        timeout=900,
    )


def _rm(container: str) -> None:
    subprocess.run(["docker", "rm", "-f", container], capture_output=True, check=False)


def _launch_ui(content) -> tuple[str, str]:
    """Startet einen Quartz-Container und gibt (Container-ID, Basis-URL) zurueck, ohne zu warten.

    Bewusst `docker run` statt `compose up`: --rm (kein Aufraeumen noetig), und Docker vergibt
    den Host-Port selbst (`-p 127.0.0.1::8080`, danach `docker port`): kein Konflikt mit einer
    laufenden Oberflaeche auf 39080 und kein Wettlauf zwischen Freigeben und Starten eines
    vorab gewaehlten Ports. Die Mounts spiegeln absichtlich die Mounts aus brain-ui/compose.yaml.
    """
    started = subprocess.run(
        [
            "docker",
            "run",
            "-d",
            "--rm",
            "-p",
            "127.0.0.1::8080",
            "-v",
            f"{content}:/usr/src/app/content:ro",
            "-v",
            f"{UI / 'quartz.config.yaml'}:/usr/src/app/quartz.config.yaml:ro",
            IMAGE,
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    container = started.stdout.strip()
    try:
        mapping = subprocess.run(
            ["docker", "port", container, "8080/tcp"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout
        port = re.search(r"127\.0\.0\.1:(\d+)", mapping)
        assert port is not None, f"kein Host-Port fuer {container}: {mapping!r}"
    except BaseException:
        _rm(container)
        raise
    return container, f"http://127.0.0.1:{port.group(1)}"


def _await_ui(bases: list[str]) -> None:
    """Wartet, bis alle Oberflaechen mit HTTP 200 antworten (gemeinsame Frist von 300 s)."""
    deadline = time.monotonic() + 300
    offen = list(bases)
    while offen:
        offen = [base for base in offen if _get(base + "/")[0] != 200]
        if not offen:
            return
        if time.monotonic() >= deadline:
            pytest.fail("Wiki-Oberflaeche antwortet nicht innerhalb von 300 s")
        time.sleep(2)


def _stage_synthetic(tmp_path_factory):
    # Eigener Inhaltsordner, weil die Beispiel-Instanz keine Seite mit status/verified hat.
    content = tmp_path_factory.mktemp("content")
    (content / "index.md").write_text("---\ntitle: Start\n---\n\nStart.\n", encoding="utf-8")
    (content / "probe.md").write_text(SYNTHETIC_PAGE, encoding="utf-8")
    content.chmod(0o755)
    return content


# --- Build-Sperre (#423, #426): ohne Docker mit Attrappen fuer Build und Image-Pruefung ------------------------


def _attrappen() -> dict:
    return {"gebaut": [], "vorhanden": True}


def _sorge(wurzel, worker, a, **kw):
    def bauen():
        a["gebaut"].append(worker)

    kw.setdefault("bauen", bauen)
    kw.setdefault("vorhanden", lambda: a["vorhanden"])
    kw.setdefault("frist", 5)
    return _sorge_fuer_ui_image(wurzel, worker, **kw)


def test_sperre_baut_einmal_und_zweiter_worker_nutzt_die_marke(tmp_path) -> None:
    a = _attrappen()
    _sorge(tmp_path, "gw0", a)
    _sorge(tmp_path, "gw1", a)
    assert a["gebaut"] == ["gw0"]


def test_marke_gilt_nur_solange_das_image_existiert(tmp_path) -> None:
    a = _attrappen()
    _sorge(tmp_path, "gw0", a)
    a["vorhanden"] = False  # Image zwischenzeitlich geloescht
    _sorge(tmp_path, "gw1", a)
    assert a["gebaut"] == ["gw0", "gw1"]


def test_wartender_worker_scheitert_nach_frist_mit_klarer_meldung(tmp_path) -> None:
    a = _attrappen()
    with open(tmp_path / "brain-ui-image.lock", "w") as fremd:
        fcntl.flock(fremd, fcntl.LOCK_EX)  # ein anderer Prozess haelt die Sperre
        start = time.monotonic()
        with pytest.raises(pytest.fail.Exception, match=r"Sperre.*brain-ui-image\.lock"):
            _sorge(tmp_path, "gw1", a, frist=0.5)
        assert time.monotonic() - start < 5, "haengt statt nach der Frist abzubrechen"
    assert a["gebaut"] == []


def test_frist_ist_ueber_umgebungsvariable_einstellbar(monkeypatch) -> None:
    monkeypatch.setenv("BRAIN_TEST_BUILD_FRIST", "7")
    assert _build_sperrfrist() == 7
    monkeypatch.setenv("BRAIN_TEST_BUILD_FRIST", "kaputt")
    assert _build_sperrfrist() == 1200
    monkeypatch.delenv("BRAIN_TEST_BUILD_FRIST")
    assert _build_sperrfrist() == 1200


def test_scheiternder_build_gibt_sperre_frei_haelt_keine_marke_und_warnt_die_anderen(
    tmp_path,
) -> None:
    a = _attrappen()

    def kaputt():
        raise subprocess.CalledProcessError(1, ["docker", "compose", "build"])

    with pytest.raises(subprocess.CalledProcessError):
        _sorge(tmp_path, "gw0", a, bauen=kaputt)
    assert not (tmp_path / "brain-ui-image.gebaut").exists()
    # Sperre ist frei (sonst haengt der naechste Aufruf bis zur Frist), und der zweite Worker baut nicht
    # selbst nochmal bis zum Timeout, sondern meldet den Fehlschlag des ersten.
    start = time.monotonic()
    with pytest.raises(pytest.fail.Exception, match=r"gw0.*gescheitert"):
        _sorge(tmp_path, "gw1", a)
    assert time.monotonic() - start < 5
    assert a["gebaut"] == []


def _build_sperrfrist() -> float:
    """Wie lange ein Worker auf die Build-Sperre wartet (Standard 1200 s: Build-Timeout 900 s plus Luft);
    BRAIN_TEST_BUILD_FRIST (Sekunden) ueberschreibt, ein unlesbarer Wert faellt auf den Standard zurueck."""
    try:
        return float(os.environ.get("BRAIN_TEST_BUILD_FRIST", "1200"))
    except ValueError:
        return 1200


def _image_vorhanden() -> bool:
    r = subprocess.run(
        ["docker", "image", "inspect", "brain-ui:local"], capture_output=True, check=False
    )
    return r.returncode == 0


def _sorge_fuer_ui_image(
    wurzel, worker_id, *, bauen=_build_image, vorhanden=_image_vorhanden, frist=None
):
    """Sorgt dafuer, dass `brain-ui:local` genau einmal je Testlauf gebaut ist (Kern der Fixture `ui_image`).

    Dateisperre im gemeinsamen Basisordner `wurzel`: Wer sie hat, baut und legt eine Marke ab; die anderen
    warten (hoechstens `frist` Sekunden, danach klarer Fehler statt Haengen) und finden die Marke. Die Marke
    gilt nur, solange das Image noch existiert (`docker image inspect`). Scheitert der Build, legt der Worker
    eine Fehlermarke ab, damit die anderen sofort mit klarer Meldung scheitern statt selbst erneut zu bauen.
    """
    frist = _build_sperrfrist() if frist is None else frist
    marke = wurzel / "brain-ui-image.gebaut"
    fehler = wurzel / "brain-ui-image.fehler"
    sperrdatei = wurzel / "brain-ui-image.lock"
    with open(sperrdatei, "w") as sperre:
        ende = time.monotonic() + frist
        while True:
            try:
                fcntl.flock(sperre, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= ende:
                    pytest.fail(
                        f"Worker {worker_id}: Build-Sperre {sperrdatei} nach {frist:g} s nicht frei "
                        "(BRAIN_TEST_BUILD_FRIST aendert die Frist); haengt ein anderer Worker im Image-Build?"
                    )
                time.sleep(0.2)
        try:
            if fehler.exists():
                pytest.fail(
                    f"Image-Build von brain-ui:local ist im Worker {fehler.read_text(encoding='utf-8').strip()} gescheitert"
                )
            if marke.exists() and not vorhanden():
                marke.unlink()  # Image ist weg: Marke ist veraltet
            if not marke.exists():
                try:
                    bauen()
                except BaseException:
                    fehler.write_text(f"{worker_id}\n", encoding="utf-8")
                    raise
                marke.write_text(f"{worker_id} {os.getpid()}\n", encoding="utf-8")
        finally:
            fcntl.flock(sperre, fcntl.LOCK_UN)


@pytest.fixture(scope="session")
def ui_image(tmp_path_factory, worker_id):
    """Baut `brain-ui:local` genau einmal je Testlauf, auch unter pytest-xdist (#423, #426).

    Unter `-n 4 --dist load` bekommt jeder Worker eigene Session-Fixtures; ohne Sperre
    bauten bis zu vier Prozesse gleichzeitig dasselbe Image. Ablauf und Fehlerpfade:
    `_sorge_fuer_ui_image`. `fcntl.flock` statt `filelock`, damit die Host-venv keine weitere
    Abhaengigkeit braucht (Linux-Host, wie der Rest der Tests).
    """
    wurzel = tmp_path_factory.getbasetemp()
    if worker_id != "master":
        wurzel = wurzel.parent
    _sorge_fuer_ui_image(wurzel, worker_id)


def _serve(content):
    """Startet einen Container auf `content`, wartet auf ihn und raeumt ihn danach ab."""
    container = None
    try:
        container, base = _launch_ui(content)
        _await_ui([base])
        yield base, container
    finally:
        if container is not None:
            _rm(container)


@pytest.fixture(scope="module")
def running_ui(ui_image):
    """Oberflaeche auf der Beispiel-Instanz; startet nur diesen einen Container."""
    yield from _serve(BEISPIEL_CONTENT)


@needs_docker
def test_ui_serves_start_page(running_ui) -> None:
    base, _ = running_ui
    status, body = _get(base + "/")
    assert status == 200
    assert _page_title() in body
    assert re.search(r"<html[^>]*\blang=\"de\"", body), "lang=de fehlt (Story 7)"


@needs_docker
def test_ui_resolves_absolute_md_link_from_content(running_ui) -> None:
    base, _ = running_ui
    # Vertrag mit llm-wiki: Der Root-Index verlinkt Seiten (`/ziel.md`) und
    # Bereichsindizes (`/antworten/index.md`) absolut. Quartz macht daraus
    # `./ziel` bzw. den Ordner-URL `./antworten/`; beide muessen aufgeloest sein.
    source = (BEISPIEL_CONTENT / "index.md").read_text(encoding="utf-8")
    targets = ABSOLUTE_MD_LINK.findall(source)
    assert targets, "Beispiel-content/index.md enthaelt keinen absoluten .md-Link"
    status, body = _get(base + "/")
    assert status == 200
    for target in targets:
        slug = target.lstrip("/")
        if slug == "index" or slug.endswith("/index"):
            slug = slug[: -len("index")]
        link = re.search(rf'<a href="\./{re.escape(slug)}"[^>]*>', body)
        assert link is not None, f"Link auf {slug} nicht aufgeloest"
        assert "broken" not in link.group(0)
        assert _get(base + "/" + slug)[0] == 200, slug


@needs_docker
def test_content_is_read_only_in_container(running_ui) -> None:
    _, container = running_ui
    result = subprocess.run(
        ["docker", "exec", container, "touch", "/usr/src/app/content/probe"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode != 0
    assert "read-only file system" in result.stderr.lower()


# --- Story 58: Eigenschaften lesbar ------------------------------------------

SYNTHETIC_PAGE = """---
title: Probe
status: draft
generated:
  by: probe-agent/probe-modell
  at: 2026-01-02T03:04:05Z
verified:
  - by: human:pr
    at: 2026-01-03T10:00:00Z
---

Probe.
"""


def _property_text(body: str, key: str) -> str:
    # Text der Eigenschaftszeile `key` ohne Tags, bis zur naechsten Zeile.
    start = body.find(f'data-property-key="{key}"')
    assert start >= 0, f"Eigenschaft {key} wird nicht angezeigt"
    row = re.split(r'data-property-key="|</details>', body[start + 1 :], maxsplit=1)[0]
    return re.sub(r"<[^>]+>", " ", row)


def _assert_no_json(text: str) -> None:
    assert '{"by"' not in text, text
    assert "&quot;by&quot;" not in text, text


@pytest.fixture(scope="module")
def synthetic_ui(ui_image, tmp_path_factory):
    yield from _serve(_stage_synthetic(tmp_path_factory))


@needs_docker
def test_ui_shows_generated_readably_on_real_page(running_ui) -> None:
    base, _ = running_ui
    source = (BEISPIEL_CONTENT / "ziel.md").read_text(encoding="utf-8")
    by = re.search(r"^generated:\n  by: (\S+)$", source, re.MULTILINE)
    assert by, "Beispiel-content/ziel.md hat kein generated.by"
    status, body = _get(base + "/ziel")
    assert status == 200
    text = _property_text(body, "generated")
    _assert_no_json(text)
    assert f"{by.group(1)} · " in text


@needs_docker
def test_ui_shows_status_and_verified_readably(synthetic_ui) -> None:
    base, _ = synthetic_ui
    status, body = _get(base + "/probe")
    assert status == 200
    assert "draft" in _property_text(body, "status")
    generated = _property_text(body, "generated")
    _assert_no_json(generated)
    assert "probe-agent/probe-modell · 2026-01-02 03:04 UTC" in generated
    verified = _property_text(body, "verified")
    _assert_no_json(verified)
    assert "human:pr · 2026-01-03 10:00 UTC" in verified


# --- Gestufte Indizes (Spec #290, Nachtrag 3): Links in Quartz ---------------

SYNTHETIC_PAGES = 250


def _brain_in(repo, *args):
    """Fuehrt ./brain im Werkzeug-Container auf einem anderen Repo (temporaer) aus.

    ./brain selbst arbeitet immer auf seinem eigenen Repo; hier wird dasselbe Image
    mit dem Unterbau dieses Repos auf `repo` angewendet (BRAIN_WURZEL).
    """
    subprocess.run(
        [str(ROOT / "brain"), "--help"], check=True, capture_output=True
    )  # baut das Image bei Bedarf
    stand = hashlib.sha256(
        b"".join(
            (ROOT / "llm-wiki" / name).read_bytes()
            for name in ("Dockerfile", "package.json", "package-lock.json")
        )
    ).hexdigest()[:12]
    subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "--user",
            f"{os.getuid()}:{os.getgid()}",
            "--volume",
            f"{ROOT}:{ROOT}:ro",
            "--volume",
            f"{repo}:{repo}",
            "--env",
            f"BRAIN_WURZEL={repo}",
            "--workdir",
            str(repo),
            f"llm-wiki-werkzeug:{stand}",
            str(ROOT / "brain"),
            *args,
        ],
        check=True,
        capture_output=True,
    )


def _stage_large_brain(tmp_path_factory):
    # Kuenstlich grosser Bereich nur im temporaeren Repo, nie in content/.
    repo = tmp_path_factory.mktemp("repo")
    (repo / "raw").mkdir()
    # Jedes Brain traegt seine Format-Version; ohne Konfiguration lehnt ./brain es ab.
    (repo / "brain-konfig.json").write_text('{"format": 2}\n', encoding="utf-8")
    area = repo / "content" / "komponenten"
    area.mkdir(parents=True)
    for i in range(SYNTHETIC_PAGES):
        title = f"{chr(65 + i % 26)}-Komponente {i:03d}"
        (area / f"k{i:03d}.md").write_text(
            f"---\ntype: komponente\ntitle: {title}\ndescription: Probe {i}\nsources: []\n"
            f"generated:\n  by: probe/0\n  at: 2026-01-01T00:00:00Z\n---\n\nText.\n",
            encoding="utf-8",
        )
    _brain_in(repo, "aufbereiten")
    (repo / "content").chmod(0o755)
    return repo / "content"


@pytest.fixture(scope="module")
def staged_index_ui(ui_image, tmp_path_factory):
    content = _stage_large_brain(tmp_path_factory)
    for base, container in _serve(content):
        yield content, base, container


@needs_docker
def test_ui_links_through_staged_indexes(staged_index_ui) -> None:
    content, base, _ = staged_index_ui
    parts = sorted(
        p.name
        for p in (content / "komponenten").iterdir()
        if p.is_dir() and p.name.startswith("index-")
    )
    assert len(parts) >= 3, "der grosse Bereich wurde nicht aufgeteilt"
    status, area = _get(base + "/komponenten/")
    assert status == 200
    seen = 0
    for part in parts:
        link = re.search(rf'<a href="[./]*komponenten/{re.escape(part)}/"[^>]*>', area)
        assert link is not None, f"Link auf {part} nicht aufgeloest"
        assert "broken" not in link.group(0), f"Link auf {part} nicht aufgeloest"
        status, body = _get(base + f"/komponenten/{part}/")
        assert status == 200, part
        assert " broken" not in body, f"defekte Links in {part}"
        for page in re.findall(r'<a href="[./]*(?:komponenten/)?(k\d{3})"[^>]*>', body):
            seen += 1
            if seen % 25 == 0:
                assert _get(base + f"/komponenten/{page}")[0] == 200, page
    assert seen == SYNTHETIC_PAGES
