"""Testzweig von ./brain im Container: Node-Kompiliercache (NODE_COMPILE_CACHE).

Der Container-Zweig ruft Node auf; ein Fake-node im PATH zeichnet die Umgebung des Testlaufs auf
(Typecheck und Stil laufen mit demselben Fake durch und liefern Exit 0). Ein einziger Lauf (Modul-Fixture)
dient allen Pruefungen. Geprueft wird: NODE_COMPILE_CACHE zeigt auf einen Ordner mit dem Praefix
/tmp/brain-node-cache., der nicht im Nutzerverzeichnis und nicht im Klon liegt; der Ordner ist fuer den
Testlauf da, leer und beschreibbar (der Fake legt einen Cache-Eintrag an, den er danach wiederfindet) und
wird vom trap im Container-Zweig nach dem Lauf entfernt.

Zusaetzlich zwei Laeufe mit echtem node (#426): Ein Wrapper im PATH laesst Typecheck und Stil durchlaufen,
fuehrt aber den `node --test`-Aufruf mit dem echten node aus (statt der Testdateien des Unterbaus eine winzige
Testdatei, damit der Lauf schnell bleibt, NODE_DEBUG_NATIVE=COMPILE_CACHE protokolliert den Cache; der Testrunner meldet die Zeilen des Kindprozesses auf stdout). Lauf 1 muss
Cache-Eintraege in den Ordner schreiben; der Wrapper rettet den Ordner vor dem trap, spielt ihn in Lauf 2 in den
dann neuen Ordner zurueck, und node muss den Eintrag annehmen ("was accepted"). Ohne node im PATH wird der Test
mit Grund uebersprungen; die Verdrahtung deckt dann weiter der Fake-node-Test ab.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest

from tests.support import ROOT

BRAIN = ROOT / "brain"

FAKE_NODE = """#!/bin/sh
case " $* " in
  *" --test "*)
    {
      printf '%s\\n' "${NODE_COMPILE_CACHE-<nicht gesetzt>}"
      if [ -d "$NODE_COMPILE_CACHE" ]; then echo "vorhanden"; else echo "fehlt"; fi
      echo "anfangs=$(ls -A "$NODE_COMPILE_CACHE" | wc -l)"
      echo eintrag > "$NODE_COMPILE_CACHE/v8-cache-eintrag" && echo "geschrieben"
      echo "danach=$(ls -A "$NODE_COMPILE_CACHE" | wc -l)"
    } > "$BRAIN_TEST_AUFZEICHNUNG"
    ;;
esac
exit 0
"""

PRAEFIX = "/tmp/brain-node-cache."


@pytest.fixture(scope="module")
def lauf(tmp_path_factory: pytest.TempPathFactory):
    tmp_path = tmp_path_factory.mktemp("node-cache")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    node = bin_dir / "node"
    node.write_text(FAKE_NODE, encoding="utf-8")
    node.chmod(0o755)
    aufzeichnung = tmp_path / "ncc.txt"
    home = tmp_path / "home"
    home.mkdir()
    env = {
        k: v
        for k, v in os.environ.items()
        if k
        not in (
            "BRAIN_IM_CONTAINER",
            "BRAIN_WURZEL",
            "BRAIN_KEINE_COMPLETION",
            "NODE_COMPILE_CACHE",
        )
    }
    env.update(
        BRAIN_IM_CONTAINER="1",
        PATH=f"{bin_dir}{os.pathsep}{env.get('PATH', '')}",
        HOME=str(home),
        XDG_DATA_HOME=str(tmp_path / "daten"),
        BRAIN_KEINE_COMPLETION="1",
        BRAIN_TEST_AUFZEICHNUNG=str(aufzeichnung),
    )
    r = subprocess.run(
        [str(BRAIN), "test"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert r.returncode == 0, r.stderr
    zeilen = aufzeichnung.read_text(encoding="utf-8").splitlines()
    ordner = zeilen[0]
    try:
        yield {"zeilen": zeilen, "ordner": ordner, "home": home}
    finally:
        # Faengt ein Fehler des trap den Ordner nicht ab, raeumt der Test ihn trotzdem weg.
        if ordner.startswith(PRAEFIX):
            shutil.rmtree(ordner, ignore_errors=True)


def test_testlauf_setzt_node_compile_cache_mit_praefix(lauf: dict) -> None:
    assert lauf["ordner"].startswith(PRAEFIX), lauf["ordner"]


def test_cache_ordner_liegt_nicht_im_nutzerverzeichnis(lauf: dict) -> None:
    cache = Path(lauf["ordner"]).resolve()
    assert not cache.is_relative_to(lauf["home"].resolve())
    assert not cache.is_relative_to(Path.home().resolve())


def test_cache_ordner_liegt_nicht_im_klon(lauf: dict) -> None:
    cache = Path(lauf["ordner"]).resolve()
    assert not cache.is_relative_to(ROOT.resolve())


def test_cache_ordner_ist_fuer_den_lauf_leer_und_beschreibbar(lauf: dict) -> None:
    assert lauf["zeilen"][1:] == ["vorhanden", "anfangs=0", "geschrieben", "danach=1"]


def test_trap_entfernt_den_cache_ordner_nach_dem_lauf(lauf: dict) -> None:
    assert not Path(lauf["ordner"]).exists()


# --- Echter node (#426) ---------------------------------------------------------------------------------

ECHTER_NODE = shutil.which("node")

WRAPPER_NODE = """#!/bin/sh
case " $* " in
  *" --test "*)
    # Gerettete Eintraege aus einem frueheren Lauf in den neuen Cache-Ordner zurueckspielen.
    if [ -d "$BRAIN_TEST_RETTUNG" ]; then cp -a "$BRAIN_TEST_RETTUNG"/. "$NODE_COMPILE_CACHE"/; fi
    NODE_DEBUG_NATIVE=COMPILE_CACHE "$BRAIN_TEST_ECHTER_NODE" --test "$BRAIN_TEST_DATEI" \
      > "$BRAIN_TEST_PROTOKOLL" 2>&1
    status=$?
    rm -rf "$BRAIN_TEST_RETTUNG" && cp -a "$NODE_COMPILE_CACHE" "$BRAIN_TEST_RETTUNG"
    echo "eintraege=$(find "$NODE_COMPILE_CACHE" -type f | wc -l)" > "$BRAIN_TEST_AUFZEICHNUNG"
    exit "$status" ;;
esac
exit 0
"""


def _lauf_mit_echtem_node(tmp_path: Path, nr: int, rettung: Path, datei: Path) -> dict:
    bin_dir = tmp_path / f"bin{nr}"
    bin_dir.mkdir()
    node = bin_dir / "node"
    node.write_text(WRAPPER_NODE, encoding="utf-8")
    node.chmod(0o755)
    protokoll = tmp_path / f"cache{nr}.log"
    aufzeichnung = tmp_path / f"ncc{nr}.txt"
    home = tmp_path / f"home{nr}"
    home.mkdir()
    env = {
        k: v
        for k, v in os.environ.items()
        if k not in ("BRAIN_WURZEL", "BRAIN_KEINE_COMPLETION", "NODE_COMPILE_CACHE")
    }
    env.update(
        BRAIN_IM_CONTAINER="1",
        PATH=f"{bin_dir}{os.pathsep}{env.get('PATH', '')}",
        HOME=str(home),
        XDG_DATA_HOME=str(tmp_path / "daten"),
        BRAIN_KEINE_COMPLETION="1",
        BRAIN_TEST_ECHTER_NODE=str(ECHTER_NODE),
        BRAIN_TEST_DATEI=str(datei),
        BRAIN_TEST_PROTOKOLL=str(protokoll),
        BRAIN_TEST_RETTUNG=str(rettung),
        BRAIN_TEST_AUFZEICHNUNG=str(aufzeichnung),
    )
    r = subprocess.run(
        [str(BRAIN), "test"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert r.returncode == 0, r.stderr + protokoll.read_text(encoding="utf-8")
    eintraege = int(aufzeichnung.read_text(encoding="utf-8").strip().split("=")[1])
    return {"eintraege": eintraege, "protokoll": protokoll.read_text(encoding="utf-8")}


@pytest.mark.skipif(
    ECHTER_NODE is None, reason="kein node im PATH: echter Cache-Lauf nicht geprueft"
)
def test_echter_node_schreibt_cache_eintraege_und_nutzt_sie_im_zweiten_lauf(tmp_path: Path) -> None:
    datei = tmp_path / "winzig.test.mjs"
    datei.write_text("import test from 'node:test';\ntest('x', () => {});\n", encoding="utf-8")
    rettung = tmp_path / "rettung"
    erster = _lauf_mit_echtem_node(tmp_path, 1, rettung, datei)
    assert erster["eintraege"] >= 1, "nach dem ersten Lauf liegen keine Cache-Eintraege im Ordner"
    assert "was accepted" not in erster["protokoll"], "erster Lauf hat schon einen Eintrag genutzt"
    zweiter = _lauf_mit_echtem_node(tmp_path, 2, rettung, datei)
    assert "was accepted" in zweiter["protokoll"], zweiter["protokoll"]
