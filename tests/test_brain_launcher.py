"""Host-Haelfte des Startskripts ./brain (ADR 0007).

Die Node-Tests laufen im Container und rufen ./brain mit BRAIN_IM_CONTAINER=1 auf; sie erreichen die
Host-Haelfte (Einhaengen von Brain-Wurzeln und Registry, Zielordner von `anlegen`, Git-Identitaet) nie.
Diese Tests rufen ./brain wie die Kuratierenden auf dem Rechner auf, mit echtem Docker. Alles ist
synthetisch: Temp-Ordner ausserhalb des Repos, Brains aus den Fixtures. Ohne Docker werden sie sichtbar
als "nicht geprueft" uebersprungen (wie in test_brain_ui_image.py).
"""

from __future__ import annotations

import contextlib
import http.server
import json
import os
import shutil
import socket
import stat
import subprocess
import tempfile
import threading
import time
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import cast

import pytest

from tests.support import ROOT
from tests.test_brain_ui_image import DOCKER_STATE

FIXTURES = ROOT / "llm-wiki" / "fixtures"
BRAIN = ROOT / "brain"

START = ROOT / "startBrainUI.sh"


_AUSGABE: dict[str, Path] = {}


@pytest.fixture(autouse=True)
def _ausgabe_ordner(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Arbeitsordner des laufenden Tests fuer Registry und Portal-Ausgabe (pytest raeumt ihn selbst auf)."""
    monkeypatch.setitem(_AUSGABE, "ordner", tmp_path / "launcher-aufrufe")


def _frische_registry() -> Path:
    """Tests schreiben nie in die echte Registry der Engine: ohne eigene Angabe bekommt jeder Aufruf eine neue."""
    return Path(tempfile.mkdtemp(prefix="registry-", dir=_neuer_ordner())) / "registry.json"


def _neuer_ordner() -> Path:
    _AUSGABE["ordner"].mkdir(parents=True, exist_ok=True)
    return _AUSGABE["ordner"]


def _portal_stand(klon: Path = ROOT) -> dict[str, tuple[int, int]]:
    """Dateien unter .brain/portal des Klons mit Groesse und Aenderungszeit (leer, wenn es den Ordner nicht gibt).

    Rein lesend: legt nichts an. Eine Datei, die zwischen Auflisten und stat verschwindet, zaehlt nicht mit.
    """
    wurzel = klon / ".brain" / "portal"
    stand: dict[str, tuple[int, int]] = {}
    if not wurzel.is_dir():
        return stand
    for d in sorted(wurzel.rglob("*")):
        try:
            if d.is_file():
                info = d.stat()
                stand[str(d.relative_to(wurzel))] = (info.st_size, info.st_mtime_ns)
        except FileNotFoundError:
            continue
    return stand


@contextlib.contextmanager
def _portal_unberuehrt(klon: Path) -> Iterator[None]:
    """Der Block darf .brain/portal des Klons nicht veraendern; fehlt der Ordner vorher und nachher, gibt es nichts zu vergleichen."""
    vorher = _portal_stand(klon)
    yield
    assert _portal_stand(klon) == vorher, (
        ".brain/portal des Klons wurde von Launcher-Tests veraendert"
    )


@pytest.fixture(scope="module", autouse=True)
def _klon_portal_bleibt_unberuehrt() -> Iterator[None]:
    """Belegt fuer #417: kein Launcher-Test schreibt nach .brain/portal des Klons (.brain ist ignoriert,
    die git-status-Warnung greift dort nicht)."""
    with _portal_unberuehrt(ROOT):
        yield


pytestmark = pytest.mark.skipif(
    DOCKER_STATE != "bereit",
    reason=f"Startskript ./brain (Host-Haelfte) nicht geprueft: {DOCKER_STATE}",
)


def _brain(*args: str, env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
    """Echter Host-Aufruf ./brain ... ohne BRAIN_IM_CONTAINER."""
    umgebung = {
        k: v for k, v in os.environ.items() if k not in ("BRAIN_IM_CONTAINER", "BRAIN_WURZEL")
    }
    umgebung["BRAIN_REGISTRY"] = str(_frische_registry())
    # Eigener Ausgabeort je Aufruf: Tests fassen .brain/portal des Klons nie an (parallele Laeufe).
    umgebung["BRAIN_PORTAL_ORDNER"] = tempfile.mkdtemp(prefix="portal-", dir=_neuer_ordner())
    umgebung.update(env or {})
    return subprocess.run(
        [str(BRAIN), *args],
        cwd=ROOT,
        env=umgebung,
        capture_output=True,
        text=True,
        timeout=300,
        check=False,
    )


def _git(wurzel: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(wurzel), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


@pytest.fixture(scope="module")
def werkstatt(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Ordner ausserhalb des Repos mit einem Fixture-Brain `alpha` und einer Registry darauf."""
    ordner = tmp_path_factory.mktemp("launcher")
    assert ROOT not in ordner.parents
    shutil.copytree(FIXTURES / "brain-format-2", ordner / "alpha")
    registry = {"brains": [{"name": "alpha", "wurzel": str(ordner / "alpha"), "port": 39002}]}
    (ordner / "registry.json").write_text(json.dumps(registry), encoding="utf-8")
    return ordner


def test_portal_waechter_ohne_portal_ordner_besteht_ohne_vergleich(tmp_path: Path) -> None:
    klon = tmp_path / "klon"
    klon.mkdir()
    with _portal_unberuehrt(klon):
        pass  # kein .brain/portal: nichts zu vergleichen, kein Fehler
    assert not (klon / ".brain").exists(), "der Waechter legt selbst nichts an"


def test_portal_waechter_erkennt_schreibung_im_attrappen_klon(tmp_path: Path) -> None:
    klon = tmp_path / "klon"
    portal = klon / ".brain" / "portal"
    portal.mkdir(parents=True)
    (portal / "alt.json").write_text("{}", encoding="utf-8")
    for schreibung in (
        lambda: (portal / "neu.json").write_text("{}", encoding="utf-8"),  # neue Datei
        lambda: (portal / "alt.json").write_text('{"a": 1}', encoding="utf-8"),  # geaenderte Datei
        lambda: (portal / "alt.json").unlink(),  # geloeschte Datei
    ):
        with pytest.raises(AssertionError, match="portal"), _portal_unberuehrt(klon):
            schreibung()
        (portal / "alt.json").write_text("{}", encoding="utf-8")
        (portal / "neu.json").unlink(missing_ok=True)


def _legt_portal_an(klon: Path) -> None:
    with _portal_unberuehrt(klon):
        (klon / ".brain" / "portal").mkdir(parents=True)
        (klon / ".brain" / "portal" / "x").write_text("1", encoding="utf-8")


def test_portal_waechter_erkennt_neu_entstandenen_portal_ordner(tmp_path: Path) -> None:
    klon = tmp_path / "klon"
    klon.mkdir()
    with pytest.raises(AssertionError, match="portal"):
        _legt_portal_an(klon)


def test_ui_findet_registry_und_brain_ausserhalb_des_repos(werkstatt: Path) -> None:
    lauf = _brain("ui", "alpha", "--env", env={"BRAIN_REGISTRY": str(werkstatt / "registry.json")})
    assert lauf.returncode == 0, lauf.stderr
    assert str(werkstatt / "alpha" / "content") in lauf.stdout


def test_portal_findet_registry_und_brain_ausserhalb_des_repos(werkstatt: Path) -> None:
    # Regressionstest (!480): portal bekam BRAIN_REGISTRY und Brain-Wurzeln nicht eingehaengt, nur ui.
    # Ohne Einhaengen steht das Brain mit Hinweis statt als Oberflaeche in der Dienst-Konfiguration.
    ziel = werkstatt / "portal-findet"
    datei = ziel / "dienst.json"
    lauf = _brain(
        "portal",
        env={"BRAIN_REGISTRY": str(werkstatt / "registry.json"), "BRAIN_PORTAL_ORDNER": str(ziel)},
    )
    assert lauf.returncode == 0, lauf.stderr
    brains = {b["name"]: b for b in json.loads(datei.read_text(encoding="utf-8"))["brains"]}
    assert brains["alpha"]["port"] == 39002
    assert "hinweis" not in brains["alpha"], "Brain muss gelesen worden sein"
    assert json.loads(lauf.stdout)["brains"] == 1


def test_brain_wurzel_ausserhalb_des_repos_wird_eingehaengt(werkstatt: Path) -> None:
    lauf = _brain("pruefen", env={"BRAIN_WURZEL": str(werkstatt / "alpha")})
    # Das Fixture-Brain hat einen bekannten Fund (Exit 1); er belegt, dass sein content/ gelesen wurde.
    assert lauf.returncode == 1, lauf.stdout + lauf.stderr
    assert "content/prozesse/stoerungsmeldung.md" in lauf.stdout


def test_anlegen_legt_ziel_ausserhalb_des_repos_an(werkstatt: Path) -> None:
    ziel = werkstatt / "neu" / "tief" / "brain"
    lauf = _brain("anlegen", str(ziel))
    assert lauf.returncode == 0, lauf.stderr
    assert (ziel / "brain-konfig.json").is_file()
    assert os.stat(ziel).st_uid == os.getuid()  # nicht von Docker als root angelegt


def test_anlegen_raeumt_vorab_angelegte_ordner_bei_ablehnung_auf() -> None:
    # Ziel in der Engine wird im Container abgelehnt; die vorab auf dem Host angelegten leeren Ordner
    # muessen wieder verschwinden (.brain/ ist ignoriert und bleibt bestehen).
    oben = ROOT / ".brain" / f"launcher-test-{uuid.uuid4().hex[:8]}"
    ziel = oben / "unter" / "ziel"
    try:
        lauf = _brain("anlegen", str(ziel))
        assert lauf.returncode != 0
        assert "Engine" in lauf.stderr
        assert not oben.exists()
    finally:
        shutil.rmtree(oben, ignore_errors=True)


def test_anlegen_lehnt_nicht_leeres_ziel_ab_und_laesst_es_unberuehrt(werkstatt: Path) -> None:
    ziel = werkstatt / "belegt"
    ziel.mkdir()
    (ziel / "vorhanden.txt").write_text("bleibt", encoding="utf-8")
    lauf = _brain("anlegen", str(ziel))
    assert lauf.returncode != 0
    assert "nicht leer" in lauf.stderr
    assert [p.name for p in ziel.iterdir()] == ["vorhanden.txt"]


def test_git_identitaet_des_brains_kommt_im_container_an(tmp_path: Path) -> None:
    brain = tmp_path / "altes-brain"
    shutil.copytree(FIXTURES / "brain-format-1", brain)
    _git(brain, "init", "-q")
    _git(brain, "config", "user.name", "Launcher Pruefer")
    _git(brain, "config", "user.email", "pruefer@beispiel.invalid")
    _git(brain, "config", "commit.gpgsign", "false")
    _git(brain, "add", "-A")
    _git(brain, "commit", "-q", "-m", "Ausgangsstand")
    lauf = _brain("migrieren", env={"BRAIN_WURZEL": str(brain)})
    assert lauf.returncode == 0, lauf.stdout + lauf.stderr
    assert _git(brain, "rev-list", "--count", "HEAD") == "2"
    assert _git(brain, "log", "-1", "--format=%an <%ae>|%cn <%ce>") == (
        "Launcher Pruefer <pruefer@beispiel.invalid>|Launcher Pruefer <pruefer@beispiel.invalid>"
    )


def _git_identitaet(name: str, email: str) -> dict[str, str]:
    """Identitaet ueber die Git-Umgebung (schlaegt die lokale Konfiguration des Klons)."""
    return {
        "GIT_CONFIG_COUNT": "2",
        "GIT_CONFIG_KEY_0": "user.name",
        "GIT_CONFIG_VALUE_0": name,
        "GIT_CONFIG_KEY_1": "user.email",
        "GIT_CONFIG_VALUE_1": email,
    }


def test_anlegen_macht_ziel_zum_git_repo_mit_identitaet_des_aufrufers(tmp_path: Path) -> None:
    ziel = tmp_path / "neu" / "brain"
    env = _git_identitaet("Host Kuratorin", "kuratorin@beispiel.invalid")
    lauf = _brain("anlegen", str(ziel), env=env)
    assert lauf.returncode == 0, lauf.stderr
    assert json.loads(lauf.stdout)["git"]["vorhanden"] is True
    assert _git(ziel, "symbolic-ref", "--short", "HEAD") == "main"
    assert _git(ziel, "rev-list", "--count", "HEAD") == "1"
    assert _git(ziel, "status", "--porcelain") == ""
    assert _git(ziel, "log", "-1", "--format=%an <%ae>|%cn <%ce>") == (
        "Host Kuratorin <kuratorin@beispiel.invalid>|Host Kuratorin <kuratorin@beispiel.invalid>"
    )


def _pfad_ohne_git(tmp_path: Path) -> str:
    """PATH mit allen Programmen des Rechners ausser git (Softlinks)."""
    bin_ordner = tmp_path / "bin-ohne-git"
    bin_ordner.mkdir()
    for ordner in os.environ["PATH"].split(os.pathsep):
        if not os.path.isdir(ordner):
            continue
        for name in os.listdir(ordner):
            ziel = bin_ordner / name
            if name != "git" and not ziel.exists() and not ziel.is_symlink():
                ziel.symlink_to(Path(ordner) / name)
    return str(bin_ordner)


def test_anlegen_ohne_git_legt_brain_an_und_repo_einrichten_holt_das_repo_nach(
    tmp_path: Path,
) -> None:
    ziel = tmp_path / "brain"
    ohne = {"PATH": _pfad_ohne_git(tmp_path)}
    assert shutil.which("git", path=ohne["PATH"]) is None
    lauf = _brain("anlegen", str(ziel), env=ohne)
    assert lauf.returncode == 0, lauf.stderr
    assert json.loads(lauf.stdout)["git"] == {"vorhanden": False}
    assert (ziel / "brain-konfig.json").is_file()
    assert not (ziel / ".git").exists()

    # Git ist jetzt (wieder) da: der Repo-Schritt laesst sich nachholen, ein zweiter Aufruf aendert nichts.
    env = {
        "BRAIN_WURZEL": str(ziel),
        **_git_identitaet("Spaeter", "spaeter@beispiel.invalid"),
    }
    erst = _brain("repo-einrichten", env=env)
    assert erst.returncode == 0, erst.stderr
    assert json.loads(erst.stdout)["git"]["init"] is True
    assert _git(ziel, "rev-list", "--count", "HEAD") == "1"
    zweit = _brain("repo-einrichten", env=env)
    assert zweit.returncode == 0, zweit.stderr
    assert json.loads(zweit.stdout)["git"]["nichtsZuTun"] is True
    assert _git(ziel, "rev-list", "--count", "HEAD") == "1"


def test_anlegen_nimmt_ziel_mit_leerem_git_an_und_lehnt_anderes_ab(tmp_path: Path) -> None:
    ziel = tmp_path / "klon"
    ziel.mkdir()
    _git(ziel, "init", "-q", "-b", "main")
    _git(ziel, "config", "test.marke", "bleibt")
    lauf = _brain("anlegen", str(ziel), env=_git_identitaet("A", "a@beispiel.invalid"))
    assert lauf.returncode == 0, lauf.stderr
    assert _git(ziel, "config", "--get", "test.marke") == "bleibt"
    assert _git(ziel, "rev-list", "--count", "HEAD") == "1"

    belegt = tmp_path / "belegt"
    belegt.mkdir()
    _git(belegt, "init", "-q", "-b", "main")
    (belegt / "notiz.txt").write_text("da", encoding="utf-8")
    abgelehnt = _brain("anlegen", str(belegt))
    assert abgelehnt.returncode != 0
    assert "nicht leer" in abgelehnt.stderr
    assert sorted(p.name for p in belegt.iterdir()) == [".git", "notiz.txt"]


# --- Registrieren und Auflisten (#388): anlegen/einrichten schreiben die Registry, liste liest sie ---


def _eintraege(registry: Path) -> list[dict[str, str]]:
    return json.loads(registry.read_text(encoding="utf-8"))["brains"]


def test_anlegen_traegt_das_brain_in_die_registry_ausserhalb_des_repos_ein(werkstatt: Path) -> None:
    # Die Registry-Datei (nicht vorhanden, Ordner noch nicht da) liegt ausserhalb des Repos; der Container
    # muss ihren Ordner schreibbar sehen, und die Datei gehoert dem Aufrufer, nicht root.
    registry = werkstatt / "neuer-ordner" / "registry.json"
    ziel = werkstatt / "registriertes-brain"
    lauf = _brain("anlegen", str(ziel), env={"BRAIN_REGISTRY": str(registry)})
    assert lauf.returncode == 0, lauf.stderr
    assert _eintraege(registry) == [
        {"name": "registriertes-brain", "wurzel": str(ziel), "port": 39002}
    ]
    assert os.stat(registry).st_uid == os.getuid()
    assert "./startBrainUI.sh start registriertes-brain" in lauf.stdout
    zweit = _brain(
        "anlegen",
        str(werkstatt / "x"),
        "--name",
        "registriertes-brain",
        env={"BRAIN_REGISTRY": str(registry)},
    )
    assert zweit.returncode == 1
    assert "--name" in zweit.stderr
    assert not (werkstatt / "x").exists()


def test_einrichten_traegt_das_brain_in_die_registry_ein_und_ist_idempotent(
    werkstatt: Path,
) -> None:
    brain = werkstatt / "eingerichtet"
    shutil.copytree(FIXTURES / "brain-format-2-leer", brain)
    registry = werkstatt / "einrichten-registry" / "registry.json"
    env = {"BRAIN_WURZEL": str(brain), "BRAIN_REGISTRY": str(registry)}
    erst = _brain("einrichten", env=env)
    assert erst.returncode == 0, erst.stderr
    assert _eintraege(registry) == [{"name": "eingerichtet", "wurzel": str(brain), "port": 39002}]
    vorher = registry.read_text(encoding="utf-8")
    zweit = _brain("einrichten", "--name", "anders", env=env)
    assert zweit.returncode == 0, zweit.stderr
    assert registry.read_text(encoding="utf-8") == vorher


def test_port_aendert_den_brain_port_in_der_registry_ausserhalb_des_repos(werkstatt: Path) -> None:
    # port schreibt die Registry wie anlegen und einrichten: ihr Ordner muss schreibbar eingehaengt sein.
    registry = werkstatt / "registry.json"
    lauf = _brain("port", "alpha", "42000", env={"BRAIN_REGISTRY": str(registry)})
    assert lauf.returncode == 0, lauf.stderr
    assert _eintraege(registry)[0]["port"] == 42000
    assert os.stat(registry).st_uid == os.getuid()


def test_liste_zeigt_registrierte_brains(werkstatt: Path) -> None:
    lauf = _brain("liste", env={"BRAIN_REGISTRY": str(werkstatt / "registry.json")})
    assert lauf.returncode == 0, lauf.stderr
    assert lauf.stdout.startswith("alpha ")
    assert str(werkstatt / "alpha") in lauf.stdout
    assert (
        "abgelehnt" not in lauf.stdout
    )  # Brain ausserhalb des Repos wurde eingehaengt und gelesen


def test_liste_haengt_eigene_brain_wurzel_nur_einmal_ein(werkstatt: Path) -> None:
    # Regressionstest: Ist das Brain zugleich Wurzel (BRAIN_WURZEL, vom Launcher des Brains gesetzt) und in der
    # Registry, hing die Registry-Schleife es ein zweites Mal ein; Docker lehnte mit "Duplicate mount point" ab
    # (Exit 125), liste und portal zeigten das Brain nicht.
    alpha = werkstatt / "alpha"
    lauf = _brain(
        "liste",
        env={
            "BRAIN_REGISTRY": str(werkstatt / "registry.json"),
            "BRAIN_WURZEL": str(alpha),
        },
    )
    assert lauf.returncode == 0, lauf.stdout + lauf.stderr
    assert "Duplicate mount point" not in lauf.stderr
    assert lauf.stdout.startswith("alpha ")


# --- Ausweichen auf freie Ports (#388): startBrainUI.sh erkennt belegte Ports auf dem Host ---


def _freier_port() -> int:
    """Ein freier Port ueber 20000, vom Betriebssystem vergeben (nie ein fester)."""
    while True:
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        if port > 20000 and port + 1000 <= 65535:
            return port


def _anderer_freier_port(*ausser: int) -> int:
    """Ein freier Port, der nicht in `ausser` steht (Ticket #71). bind(0) kann den Port eines Brains wieder liefern:
    Dann bliebe der Plan gleich, und der Test wartete auf eine Neuerzeugung, die nie kommt."""
    while True:
        port = _freier_port()
        if port not in ausser:
            return port


@pytest.fixture
def start_umgebung(tmp_path: Path) -> dict[str, object]:
    """Registry mit Brain `alpha` und eine Docker-Attrappe, die nur den Aufruf aufzeichnet (`run` merkt sich
    Plan und Portal-Port als Stand des Containers)."""
    echtes_docker = shutil.which("docker")
    assert echtes_docker
    port, ws = _freier_port(), _freier_port()
    brain = tmp_path / "alpha"
    shutil.copytree(FIXTURES / "brain-format-2-leer", brain)
    konfig = {"format": 2, "oberflaeche": {"titel": "Alpha", "port": port, "wsPort": ws}}
    (brain / "brain-konfig.json").write_text(json.dumps(konfig), encoding="utf-8")
    registry = tmp_path / "registry.json"
    registry.write_text(
        json.dumps({"brains": [{"name": "alpha", "wurzel": str(brain), "port": port}]}),
        encoding="utf-8",
    )
    bin_ordner = tmp_path / "bin"
    bin_ordner.mkdir()
    aufzeichnung = tmp_path / "aufruf.txt"
    attrappe = bin_ordner / "docker"
    zustand = (
        tmp_path / "container.txt"
    )  # Stand des "Portal-Containers": plan|port|laeuft (leer: gibt es nicht)
    protokoll = tmp_path / "docker.log"
    attrappe.write_text(
        "#!/bin/sh\n"
        f'echo "$*" >> "{protokoll}"\n'
        'case "$1" in\n'
        "  info) exit 0 ;;\n"
        f'  inspect) [ -s "{zustand}" ] && cat "{zustand}" && exit 0; exit 1 ;;\n'
        f'  rm) : > "{zustand}"; exit 0 ;;\n'
        "  run)\n"
        "    plan=''; port=''\n"
        '    for a in "$@"; do\n'
        '      case "$a" in\n'
        "        brain.plan=*) plan=${a#brain.plan=} ;;\n"
        "        brain.portal-port=*) port=${a#brain.portal-port=} ;;\n"
        "      esac\n"
        "    done\n"
        f'    echo "$plan|$port|true" > "{zustand}"\n'
        f'    echo "portal=$port" > "{aufzeichnung}"\n'
        "    exit 0 ;;\n"
        "esac\n"
        "exit 0\n",
        encoding="utf-8",
    )
    attrappe.chmod(attrappe.stat().st_mode | stat.S_IEXEC)
    # Nie die Standardports 39000 bis 39002: Portal und Beispiel-Instanz bekommen freie Ports (ein echtes Portal darf laufen).
    beispiel, wunsch = _freier_port(), _freier_port()
    env = {
        "PATH": f"{bin_ordner}{os.pathsep}{os.environ['PATH']}",
        "BRAIN_DOCKER": echtes_docker,
        "BRAIN_REGISTRY": str(registry),
        "BRAIN_PORTAL_BEISPIELPORT": str(beispiel),
        "BRAIN_PORTAL_WUNSCH": str(wunsch),
        "BRAIN_PORTAL_ORDNER": str(tmp_path / "portal-ordner"),  # nie .brain/portal des Klons
    }
    return {
        "env": env,
        "zustand": zustand,
        "protokoll": protokoll,
        "registry": registry,
        "brain": brain,
        "port": port,
        "beispiel": beispiel,
        "wunsch": wunsch,
        "ws": ws,
        "konfig": brain / "brain-konfig.json",
        "aufruf": aufzeichnung,
    }


def _portal_ordner(start_umgebung: dict[str, object]) -> str:
    env = cast("dict[str, str]", start_umgebung["env"])
    return env["BRAIN_PORTAL_ORDNER"]


def _start(*args: str, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    umgebung = {
        k: v for k, v in os.environ.items() if k not in ("BRAIN_IM_CONTAINER", "BRAIN_WURZEL")
    }
    umgebung.update(env)
    return subprocess.run(
        [str(START), *args],
        cwd=ROOT,
        env=umgebung,
        capture_output=True,
        text=True,
        timeout=300,
        check=False,
    )


def _ports(aufruf: Path) -> dict[str, int]:
    ergebnis: dict[str, int] = {}
    for teil in aufruf.read_text(encoding="utf-8").split():
        name, _, wert = teil.partition("=")
        if wert.isdigit():
            ergebnis[name] = int(wert)
    return ergebnis


def test_portal_weicht_bei_belegtem_port_aus(start_umgebung: dict[str, object]) -> None:
    wunsch = _freier_port()
    env = {**start_umgebung["env"], "BRAIN_PORTAL_WUNSCH": str(wunsch)}  # type: ignore[dict-item]
    with socket.socket() as besetzt:
        besetzt.bind(("127.0.0.1", wunsch))
        besetzt.listen()
        lauf = _start("portal", env=env)
    assert lauf.returncode == 0, lauf.stderr
    port = _ports(start_umgebung["aufruf"])["portal"]  # type: ignore[arg-type]
    assert port != wunsch
    assert f"Port {wunsch} ist belegt" in lauf.stderr
    assert f"http://localhost:{port}/" in lauf.stdout


# --- Portal als Container (#398): Plan ausfuehren, Neuerzeugung bei geaendertem Plan, belegte Brain-Ports ---


def _docker_aufrufe(start_umgebung: dict[str, object], verb: str) -> list[str]:
    protokoll: Path = start_umgebung["protokoll"]  # type: ignore[assignment]
    if not protokoll.exists():
        return []
    return [
        z for z in protokoll.read_text(encoding="utf-8").splitlines() if z.split(" ")[0] == verb
    ]


def test_portal_ohne_argument_veroeffentlicht_brain_ports_einzeln_und_haengt_repos_lesend_ein(
    start_umgebung: dict[str, object],
) -> None:
    lauf = _start(env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 0, lauf.stderr
    (run,) = _docker_aufrufe(start_umgebung, "run")
    port = start_umgebung["port"]
    brain = start_umgebung["brain"]
    assert f"--publish 127.0.0.1:{port}:{port}" in run
    assert (
        f"--publish 127.0.0.1:{start_umgebung['beispiel']}:{start_umgebung['beispiel']}" in run
    ), "Beispiel-Instanz"
    assert f"--volume {brain}:{brain}:ro" in run
    wunsch = start_umgebung["wunsch"]
    assert f"--publish 127.0.0.1:{wunsch}:{wunsch}" in run, "das Portal selbst"
    assert "run -d " in run, "losgeloest: Strg+C beendet nur das Mitlesen des Logs"
    assert f"BRAIN_PORTAL_PORT={wunsch}" in run
    assert "BRAIN_PORTAL_BIND=0.0.0.0" in run, (
        "im Container; veroeffentlicht wird nur auf 127.0.0.1"
    )
    assert f"{_portal_ordner(start_umgebung)}/dienst.json" in run
    assert "brain-ui:local node" in run


def test_portal_bleibt_bei_gleichem_plan_unveraendert(start_umgebung: dict[str, object]) -> None:
    env = start_umgebung["env"]  # type: ignore[assignment]
    assert _start(env=env).returncode == 0
    zweiter = _start(env=env)
    assert zweiter.returncode == 0, zweiter.stderr
    assert len(_docker_aufrufe(start_umgebung, "run")) == 1
    assert _docker_aufrufe(start_umgebung, "rm") == []
    assert "unverändert" in zweiter.stdout


def test_portal_erzeugt_den_container_bei_geaendertem_plan_neu(
    start_umgebung: dict[str, object],
) -> None:
    env = start_umgebung["env"]  # type: ignore[assignment]
    assert _start(env=env).returncode == 0
    registry: Path = start_umgebung["registry"]  # type: ignore[assignment]
    daten = json.loads(registry.read_text(encoding="utf-8"))
    daten["brains"][0]["port"] = _anderer_freier_port(
        cast(int, start_umgebung["port"]), cast(int, start_umgebung["beispiel"])
    )  # neuer Brain-Port = geaenderter Plan
    registry.write_text(json.dumps(daten), encoding="utf-8")
    lauf = _start(env=env)
    assert lauf.returncode == 0, lauf.stderr
    assert len(_docker_aufrufe(start_umgebung, "rm")) == 1
    assert len(_docker_aufrufe(start_umgebung, "run")) == 2
    assert (
        f"--publish 127.0.0.1:{daten['brains'][0]['port']}:"
        in _docker_aufrufe(start_umgebung, "run")[1]
    )


def test_portal_bricht_bei_belegtem_brain_port_ab_und_weicht_nie_aus(
    start_umgebung: dict[str, object],
) -> None:
    registry: Path = start_umgebung["registry"]  # type: ignore[assignment]
    vorher = registry.read_text(encoding="utf-8")
    with socket.socket() as besetzt:
        besetzt.bind(("127.0.0.1", start_umgebung["port"]))  # type: ignore[arg-type]
        besetzt.listen()
        lauf = _start(env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode != 0
    assert f"Port {start_umgebung['port']} (Brain alpha) ist belegt von" in lauf.stderr
    assert "./brain port alpha" in lauf.stderr
    assert _docker_aufrufe(start_umgebung, "run") == []
    assert registry.read_text(encoding="utf-8") == vorher


def test_portal_liest_nach_dem_losgeloesten_start_nur_das_log_mit(
    start_umgebung: dict[str, object],
) -> None:
    # Strg+C beendet nur `docker logs -f`; der Container (Portal und Brains) laeuft weiter.
    lauf = _start(env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 0, lauf.stderr
    assert _docker_aufrufe(start_umgebung, "logs") == ["logs -f brain-portal"]
    assert "docker stop brain-portal" in lauf.stdout


# --- eigener Containername und Ausgabeort fuer Wegwerf-Aufbauten (tests/abnahme-portal.sh) ---


def test_container_name_ueber_brain_portal_container_aenderbar(
    start_umgebung: dict[str, object],
) -> None:
    env = {**start_umgebung["env"], "BRAIN_PORTAL_CONTAINER": "brain-abnahme-1"}  # type: ignore[dict-item]
    assert _start(env=env).returncode == 0
    (run,) = _docker_aufrufe(start_umgebung, "run")
    assert "--name brain-abnahme-1 " in run
    assert "--name brain-portal " not in run
    assert _docker_aufrufe(start_umgebung, "logs") == ["logs -f brain-abnahme-1"]
    inspiziert = _docker_aufrufe(start_umgebung, "inspect")
    assert inspiziert
    assert all(z.endswith(" brain-abnahme-1") for z in inspiziert)


def test_container_name_standard_bleibt_brain_portal(start_umgebung: dict[str, object]) -> None:
    assert _start(env=start_umgebung["env"]).returncode == 0  # type: ignore[arg-type]
    (run,) = _docker_aufrufe(start_umgebung, "run")
    assert "--name brain-portal " in run


@pytest.mark.parametrize(
    "zufall_liefert_alten_port",
    [pytest.param(False, id="neuer-port"), pytest.param(True, id="zufall-gleich")],
)
def test_neuerzeugung_und_stop_nutzen_den_eigenen_containernamen(
    start_umgebung: dict[str, object],
    monkeypatch: pytest.MonkeyPatch,
    zufall_liefert_alten_port: bool,
) -> None:
    env = {
        **start_umgebung["env"],  # type: ignore[dict-item]
        "BRAIN_PORTAL_CONTAINER": "brain-abnahme-2",
    }
    assert _start(env=env).returncode == 0
    registry: Path = start_umgebung["registry"]  # type: ignore[assignment]
    if zufall_liefert_alten_port:
        # Regressionsfall (Ticket #71): Die nächste Ziehung liefert den Port, den das Brain schon trägt. bind(0)
        # kann sich wiederholen; der Test darf dann nicht stillschweigend ohne Planänderung weiterlaufen.
        ziehung = _freier_port
        alte = iter([cast(int, start_umgebung["port"])])
        monkeypatch.setitem(globals(), "_freier_port", lambda: next(alte, None) or ziehung())
    daten = json.loads(registry.read_text(encoding="utf-8"))
    daten["brains"][0]["port"] = _anderer_freier_port(
        cast(int, start_umgebung["port"]), cast(int, start_umgebung["beispiel"])
    )
    registry.write_text(json.dumps(daten), encoding="utf-8")
    assert _start(env=env).returncode == 0
    assert _docker_aufrufe(start_umgebung, "rm") == ["rm -f brain-abnahme-2"]


@pytest.mark.parametrize("name", ["-x", "a b", "a/b", "a;b"])
def test_ungueltiger_containername_wird_abgelehnt(
    start_umgebung: dict[str, object], name: str
) -> None:
    env = {**start_umgebung["env"], "BRAIN_PORTAL_CONTAINER": name}  # type: ignore[dict-item]
    lauf = _start(env=env)
    assert lauf.returncode == 2
    assert "BRAIN_PORTAL_CONTAINER" in lauf.stderr
    assert _docker_aufrufe(start_umgebung, "run") == []


def test_portal_ordner_lenkt_dienst_json_um_ohne_den_klon_anzufassen(werkstatt: Path) -> None:
    standard = ROOT / ".brain" / "portal" / "dienst.json"
    vorher = standard.read_bytes() if standard.exists() else None
    ziel = werkstatt / "umgelenkt" / "portal"
    lauf = _brain(
        "portal",
        env={"BRAIN_REGISTRY": str(werkstatt / "registry.json"), "BRAIN_PORTAL_ORDNER": str(ziel)},
    )
    assert lauf.returncode == 0, lauf.stderr
    brains = {b["name"] for b in json.loads((ziel / "dienst.json").read_text("utf-8"))["brains"]}
    assert "alpha" in brains
    assert (ziel / "konfig" / "alpha.yaml").exists()
    assert json.loads(lauf.stdout)["datei"] == str(ziel / "dienst.json")
    nachher = standard.read_bytes() if standard.exists() else None
    assert nachher == vorher, "die Datei im Engine-Klon darf nicht angefasst werden"


def test_beispielport_wird_bis_zum_container_plan_durchgereicht(
    start_umgebung: dict[str, object],
) -> None:
    lauf = _start(env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 0, lauf.stderr
    (run,) = _docker_aufrufe(start_umgebung, "run")
    assert "127.0.0.1:39001:39001" not in run, "Standardport 39001 wird nicht veroeffentlicht"


def test_beispielport_standard_ist_39001(werkstatt: Path) -> None:
    lauf = _brain("portal", "--env", env={"BRAIN_REGISTRY": str(werkstatt / "registry.json")})
    assert lauf.returncode == 0, lauf.stderr
    assert "'127.0.0.1:39001:39001'" in lauf.stdout


@pytest.mark.parametrize("wert", ["abc", "80", "70000"])
def test_ungueltiger_beispielport_wird_abgelehnt(werkstatt: Path, wert: str) -> None:
    lauf = _brain(
        "portal",
        env={"BRAIN_REGISTRY": str(werkstatt / "registry.json"), "BRAIN_PORTAL_BEISPIELPORT": wert},
    )
    assert lauf.returncode == 2
    assert "BRAIN_PORTAL_BEISPIELPORT" in lauf.stderr


@pytest.mark.parametrize("ordner", ["relativ/pfad", "/tmp/a:b"])
def test_portal_ordner_muss_absolut_ohne_doppelpunkt_sein(ordner: str) -> None:
    lauf = _brain("portal", env={"BRAIN_PORTAL_ORDNER": ordner})
    assert lauf.returncode == 2
    assert "BRAIN_PORTAL_ORDNER" in lauf.stderr


# --- --dauerhaft und stop (#403) ---


def test_dauerhaft_setzt_die_neustartregel_und_verzichtet_auf_rm(
    start_umgebung: dict[str, object],
) -> None:
    lauf = _start("--dauerhaft", env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 0, lauf.stderr
    (run,) = _docker_aufrufe(start_umgebung, "run")
    assert "--restart unless-stopped" in run
    assert "--rm" not in run.split(" "), "--rm und --restart schliessen sich in Docker aus"
    assert "Dauerhaft" in lauf.stdout


def test_ohne_dauerhaft_gibt_es_keine_neustartregel(start_umgebung: dict[str, object]) -> None:
    assert _start(env=start_umgebung["env"]).returncode == 0  # type: ignore[arg-type]
    (run,) = _docker_aufrufe(start_umgebung, "run")
    assert "--restart" not in run
    assert "--rm" in run.split(" ")


def test_geaenderte_neustartregel_erzeugt_den_container_neu(
    start_umgebung: dict[str, object],
) -> None:
    env = start_umgebung["env"]  # type: ignore[assignment]
    assert _start(env=env).returncode == 0
    zwei = _start("--dauerhaft", env=env)
    assert zwei.returncode == 0, zwei.stderr
    assert len(_docker_aufrufe(start_umgebung, "rm")) == 1
    assert len(_docker_aufrufe(start_umgebung, "run")) == 2
    # gleicher Plan, gleiche Regel: nichts zu tun
    drei = _start("--dauerhaft", env=env)
    assert "unverändert" in drei.stdout
    assert len(_docker_aufrufe(start_umgebung, "run")) == 2
    # zurueck ohne Flag: wieder neu, ohne Regel
    vier = _start(env=env)
    assert vier.returncode == 0, vier.stderr
    assert len(_docker_aufrufe(start_umgebung, "run")) == 3
    assert "--restart" not in _docker_aufrufe(start_umgebung, "run")[2]


def test_dauerhaft_haengt_den_registry_ordner_schreibbar_ein(
    start_umgebung: dict[str, object],
) -> None:
    assert _start("--dauerhaft", env=start_umgebung["env"]).returncode == 0  # type: ignore[arg-type]
    (run,) = _docker_aufrufe(start_umgebung, "run")
    ordner = Path(start_umgebung["registry"]).parent  # type: ignore[arg-type]
    registry = start_umgebung["registry"]
    assert f"--volume {ordner}:{ordner} " in run, "schreibbar, nicht :ro"
    assert f"BRAIN_REGISTRY={registry}" in run


def test_dauerhaft_nur_fuer_das_portal(start_umgebung: dict[str, object]) -> None:
    for args in (["--dauerhaft", "start", "alpha"], ["--dauerhaft", "stop"], ["--dauerhaft", "x"]):
        lauf = _start(*args, env=start_umgebung["env"])  # type: ignore[arg-type]
        assert lauf.returncode == 2, args
        assert "Aufruf:" in lauf.stderr
    assert _docker_aufrufe(start_umgebung, "run") == []


class _FakePortal:
    """Kleiner HTTP-Server statt des Portals: liefert die Seite mit Token, nimmt POSTs mit Token an."""

    def __init__(self, port: int | None = None, *, binde: bool = True) -> None:
        self.posts: list[tuple[str, str | None]] = []
        self.port = port or _freier_port()
        fake = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args: object) -> None:
                pass

            def do_GET(self) -> None:  # noqa: N802
                if self.path == "/api/zustand":
                    body = b'[{"name":"alpha","zustand":"laeuft","seit":1}]'
                else:
                    body = b'<meta name="brain-token" content="tok123">'
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self) -> None:  # noqa: N802
                fake.posts.append((self.path, self.headers.get("portal-token")))
                ok = self.path != "/api/brains/nix/stop"
                self.send_response(200 if ok else 404)
                self.end_headers()

        self._handler = Handler
        self.server: http.server.HTTPServer | None = None
        if binde:
            self.binde()

    def binde(self) -> None:
        self.server = http.server.HTTPServer(("127.0.0.1", self.port), self._handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self) -> None:
        if self.server:
            self.server.shutdown()
            self.server.server_close()


@pytest.fixture
def fake_portal(start_umgebung: dict[str, object]):  # type: ignore[no-untyped-def]
    portal = _FakePortal()
    zustand: Path = start_umgebung["zustand"]  # type: ignore[assignment]
    zustand.write_text(f"plan|{portal.port}|true\n", encoding="utf-8")
    yield portal
    portal.close()


def test_stop_mit_name_stoppt_ein_brain_ueber_die_portal_api(
    start_umgebung: dict[str, object], fake_portal: _FakePortal
) -> None:
    lauf = _start("stop", "alpha", env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 0, lauf.stderr
    assert fake_portal.posts == [("/api/brains/alpha/stop", "tok123")]
    assert "alpha gestoppt" in lauf.stdout
    assert _docker_aufrufe(start_umgebung, "stop") == [], "der Portal-Container bleibt"


def test_stop_ohne_name_stoppt_alle_brains(
    start_umgebung: dict[str, object], fake_portal: _FakePortal
) -> None:
    lauf = _start("stop", env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 0, lauf.stderr
    assert fake_portal.posts == [("/api/stop-alle", "tok123")]
    assert "Alle Brains gestoppt" in lauf.stdout


def test_stop_meldet_unbekanntes_brain(
    start_umgebung: dict[str, object], fake_portal: _FakePortal
) -> None:
    lauf = _start("stop", "nix", env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 1
    assert "abgelehnt" in lauf.stderr


def test_stop_ohne_laufendes_portal_tut_nichts(start_umgebung: dict[str, object]) -> None:
    lauf = _start("stop", env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 0
    assert "läuft nicht" in lauf.stderr


# --- start <name>: Portal plus Start des Brains ueber die API (Spec #393), Warnung bei Neuerzeugung ---


def _stand_mit_portal_port(start_umgebung: dict[str, object], port: int) -> None:
    """Der Attrappen-Container laeuft mit dem aktuellen Plan, sein Portal lauscht auf `port` (Fake-Portal)."""
    zustand: Path = start_umgebung["zustand"]  # type: ignore[assignment]
    plan = zustand.read_text(encoding="utf-8").split("|")[0]
    zustand.write_text(f"{plan}|{port}|true\n", encoding="utf-8")


def test_start_mit_name_startet_das_brain_ueber_die_portal_api_und_nennt_seinen_port(
    start_umgebung: dict[str, object],
) -> None:
    assert _start(env=start_umgebung["env"]).returncode == 0  # type: ignore[arg-type]
    portal = _FakePortal()
    try:
        _stand_mit_portal_port(start_umgebung, portal.port)
        env = {**start_umgebung["env"], "BRAIN_PORTAL_WUNSCH": ""}  # type: ignore[dict-item]
        lauf = _start("start", "alpha", env=env)
        assert lauf.returncode == 0, lauf.stderr
        assert portal.posts == [("/api/brains/alpha/start", "tok123")]
        assert f"http://localhost:{start_umgebung['port']}/" in lauf.stdout
        assert len(_docker_aufrufe(start_umgebung, "run")) == 1, "Portal nicht neu erzeugt"
        assert _docker_aufrufe(start_umgebung, "compose") == [], "kein Container je Brain"
    finally:
        portal.close()


def test_start_mit_name_startet_das_portal_wie_ohne_argument_und_dann_das_brain(
    start_umgebung: dict[str, object],
) -> None:
    wunsch = _freier_port()
    env = {**start_umgebung["env"], "BRAIN_PORTAL_WUNSCH": str(wunsch)}  # type: ignore[dict-item]
    portal = _FakePortal(wunsch, binde=False)  # erst nach dem Containerstart erreichbar
    protokoll: Path = start_umgebung["protokoll"]  # type: ignore[assignment]
    umgebung = {
        k: v for k, v in os.environ.items() if k not in ("BRAIN_IM_CONTAINER", "BRAIN_WURZEL")
    }
    umgebung.update(env)
    prozess = subprocess.Popen(
        [str(START), "start", "alpha"],
        cwd=ROOT,
        env=umgebung,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    try:
        for _ in range(300):
            if protokoll.exists() and "run " in protokoll.read_text(encoding="utf-8"):
                break
            time.sleep(0.1)
        portal.binde()
        out, err = prozess.communicate(timeout=120)
    finally:
        prozess.kill()
        portal.close()
    assert prozess.returncode == 0, err
    (run,) = _docker_aufrufe(start_umgebung, "run")
    assert f"--publish 127.0.0.1:{start_umgebung['port']}:" in run
    assert portal.posts == [("/api/brains/alpha/start", "tok123")]
    assert f"http://localhost:{start_umgebung['port']}/" in out


def test_start_mit_name_bricht_bei_belegtem_brain_port_ab_ohne_auszuweichen(
    start_umgebung: dict[str, object],
) -> None:
    with socket.socket() as besetzt:
        besetzt.bind(("127.0.0.1", start_umgebung["port"]))  # type: ignore[arg-type]
        besetzt.listen()
        lauf = _start("start", "alpha", env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode != 0
    assert f"Port {start_umgebung['port']} (Brain alpha) ist belegt von" in lauf.stderr
    assert "weiche" not in lauf.stderr
    assert _docker_aufrufe(start_umgebung, "run") == []


def test_start_mit_unbekanntem_namen_bricht_ab(start_umgebung: dict[str, object]) -> None:
    lauf = _start("start", "nix", env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 1
    assert "nix" in lauf.stderr
    assert _docker_aufrufe(start_umgebung, "run") == []


def test_belegter_brain_port_meldung_nennt_port_brain_und_verursacher(
    start_umgebung: dict[str, object],
) -> None:
    if shutil.which("ss") is None:
        pytest.skip("ss fehlt: der Rueckfall wird im naechsten Test geprueft")
    with socket.socket() as besetzt:
        besetzt.bind(("127.0.0.1", start_umgebung["port"]))  # type: ignore[arg-type]
        besetzt.listen()
        lauf = _start(env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode != 0
    assert f"Port {start_umgebung['port']} (Brain alpha) ist belegt von" in lauf.stderr, lauf.stderr
    assert f"(PID {os.getpid()})" in lauf.stderr, lauf.stderr


def test_belegter_brain_port_ohne_ss_meldet_allgemeinen_verursacher(
    start_umgebung: dict[str, object],
) -> None:
    # Attrappe `ss` ohne Ausgabe (fehlendes oder nicht lesbares ss): Rueckfalltext statt Name und PID.
    ss = Path(start_umgebung["zustand"]).parent / "bin" / "ss"  # type: ignore[arg-type]
    ss.write_text("#!/bin/sh\nexit 1\n", encoding="utf-8")
    ss.chmod(ss.stat().st_mode | stat.S_IEXEC)
    with socket.socket() as besetzt:
        besetzt.bind(("127.0.0.1", start_umgebung["port"]))  # type: ignore[arg-type]
        besetzt.listen()
        lauf = _start(env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode != 0
    assert (
        f"Port {start_umgebung['port']} (Brain alpha) ist belegt von ein fremdes Programm "
        "(Prozess nicht ermittelbar)" in lauf.stderr
    ), lauf.stderr


def _plan_aendern(start_umgebung: dict[str, object]) -> None:
    registry: Path = start_umgebung["registry"]  # type: ignore[assignment]
    daten = json.loads(registry.read_text(encoding="utf-8"))
    daten["brains"][0]["port"] = _anderer_freier_port(
        cast(int, start_umgebung["port"]), cast(int, start_umgebung["beispiel"])
    )
    registry.write_text(json.dumps(daten), encoding="utf-8")


def test_neuerzeugung_warnt_vor_dem_stopp_laufender_brains_und_nennt_sie(
    start_umgebung: dict[str, object],
) -> None:
    env = start_umgebung["env"]  # type: ignore[assignment]
    assert _start(env=env).returncode == 0
    portal = _FakePortal()
    try:
        _stand_mit_portal_port(start_umgebung, portal.port)
        _plan_aendern(start_umgebung)
        lauf = _start(env=env)
    finally:
        portal.close()
    assert lauf.returncode == 0, lauf.stderr
    assert "WARNUNG" in lauf.stderr
    assert "stoppt die laufenden Brains: alpha" in lauf.stderr
    assert len(_docker_aufrufe(start_umgebung, "rm")) == 1


def test_neuerzeugung_warnt_allgemein_wenn_der_zustand_nicht_abfragbar_ist(
    start_umgebung: dict[str, object],
) -> None:
    env = start_umgebung["env"]  # type: ignore[assignment]
    assert _start(env=env).returncode == 0
    _stand_mit_portal_port(start_umgebung, _freier_port())  # dort lauscht niemand
    _plan_aendern(start_umgebung)
    lauf = _start(env=env)
    assert lauf.returncode == 0, lauf.stderr
    assert "WARNUNG" in lauf.stderr
    assert "alle darin laufenden Brains" in lauf.stderr


def test_erste_erzeugung_ohne_laufenden_container_warnt_nicht(
    start_umgebung: dict[str, object],
) -> None:
    lauf = _start(env=start_umgebung["env"])  # type: ignore[arg-type]
    assert lauf.returncode == 0, lauf.stderr
    assert "WARNUNG" not in lauf.stderr


def test_externe_quelle_des_brains_wird_eingehaengt(tmp_path: Path) -> None:
    """Das Register externer Quellen liegt im Brain (BRAIN_WURZEL), nicht im Engine-Klon: der Launcher
    muss die Pfade aus dem Brain-Register einhängen, sonst meldet die Engine sie als nicht gefunden."""
    extern = tmp_path / "Ablage (Kopie) #1"
    extern.mkdir()
    (extern / "notiz.md").write_text("# Notiz\n", encoding="utf-8")
    brain = tmp_path / "beta"
    shutil.copytree(FIXTURES / "brain-format-2", brain)
    (brain / ".local").mkdir(exist_ok=True)
    (brain / ".local" / "externe-quellen.txt").write_text(f"ablage {extern}\n", encoding="utf-8")
    lauf = _brain("fassungen", "--extern", "--offen", "ablage", env={"BRAIN_WURZEL": str(brain)})
    assert lauf.returncode == 0, lauf.stdout + lauf.stderr
    assert "notiz.md" in lauf.stdout, lauf.stdout
