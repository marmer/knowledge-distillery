"""tests/sonar_bestand.py: Bestands-Gate der SonarCloud-Analyse (Ticket #30, Spec #20).

Die Prüflogik bekommt ihre API als Argument; die Tests setzen eine Fake-API ein. Je Kriterium gibt
es einen roten Fall, dazu API-Fehler, fehlende oder veraltete Analyse und der Ablauf auf PRs.
Ein Test bindet die Verdrahtung in sonar.yml fest, damit der Schritt nach dem Quality Gate läuft und
nicht mit continue-on-error entschärft wird.
"""

from __future__ import annotations

import io
import urllib.error

import pytest
import yaml

from tests import sonar_bestand as sb
from tests.support import ROOT

PROJEKT = "marmer_knowledge-distillery"
TASK = "AZtask"
ANALYSE = "AZanalyse"
MAIN = {"branch": "main"}
PR = {"pullRequest": "42"}
NULL = {"BUG": 0, "VULNERABILITY": 0, "BLOCKER": 0, "CRITICAL": 0, "HOTSPOTS": 0}


class FakeApi:
    """Antwortet wie die SonarCloud-Web-API; je Bezug (main oder PR) eigene Zähler."""

    def __init__(
        self,
        stand=None,
        pr_stand=None,
        ce_status="SUCCESS",
        neueste_analyse=ANALYSE,
        analysen_leer=False,
        fehler_bei=None,
        antwort_ohne=None,
    ):
        self.stand = {"branch": dict(NULL), "pullRequest": dict(NULL)}
        if stand is not None:
            self.stand["branch"].update(stand)
        if pr_stand is not None:
            self.stand["pullRequest"].update(pr_stand)
        self.ce_status = ce_status
        self.neueste_analyse = neueste_analyse
        self.analysen_leer = analysen_leer
        self.fehler_bei = fehler_bei
        self.antwort_ohne = antwort_ohne
        self.aufrufe: list[tuple[str, dict]] = []

    def get(self, pfad, params):
        self.aufrufe.append((pfad, dict(params)))
        if self.fehler_bei == pfad:
            raise sb.SonarFehler(f"API {pfad}: HTTP 503")
        bezug = "pullRequest" if "pullRequest" in params else "branch"
        zaehler = self.stand[bezug]
        if pfad == "api/ce/task":
            return {"task": {"id": TASK, "status": self.ce_status, "analysisId": ANALYSE}}
        if pfad == "api/project_analyses/search":
            if self.analysen_leer:
                return {"analyses": []}
            return {"analyses": [{"key": self.neueste_analyse}]}
        if pfad == "api/issues/search":
            schluessel = params["severities"] if "severities" in params else params["types"]
            wert = zaehler[schluessel]
            antwort = {"total": wert, "issues": []}
        elif pfad == "api/hotspots/search":
            antwort = {"paging": {"total": zaehler["HOTSPOTS"]}, "hotspots": []}
        else:
            raise AssertionError(f"unerwarteter Pfad {pfad}")
        if self.antwort_ohne == pfad:
            return {}
        return antwort


def _warten(_sekunden):
    return None


def _lauf(api, bezug=MAIN, warten=_warten):
    return sb.pruefe_lauf(api, projekt=PROJEKT, task_id=TASK, bezug=bezug, warten=warten)


# --- Positivfälle ----------------------------------------------------------------------------


def test_hart_sauberer_bestand_ist_gruen():
    assert _lauf(FakeApi()) == []


def test_pr_ohne_bestandsaenderung_ist_gruen():
    assert _lauf(FakeApi(stand={"BUG": 3}, pr_stand={"BUG": 3}), bezug=PR) == []


def test_pr_der_bestand_verbessert_ist_gruen():
    # Behebungen, die noch nicht auf main sind, blockieren den PR nicht.
    api = FakeApi(stand={"BUG": 5, "HOTSPOTS": 2}, pr_stand={"BUG": 0, "HOTSPOTS": 0})
    assert _lauf(api, bezug=PR) == []


def test_pr_fragt_den_pr_und_den_main_stand_getrennt_ab():
    api = FakeApi()
    _lauf(api, bezug=PR)
    abfragen = [p for pfad, p in api.aufrufe if "issues" in pfad or "hotspots" in pfad]
    assert any(p.get("pullRequest") == "42" and "branch" not in p for p in abfragen)
    assert any(p.get("branch") == "main" and "pullRequest" not in p for p in abfragen)


# --- Negativfälle: je Kriterium ein roter Fall --------------------------------------------------


@pytest.mark.parametrize(
    "stand, erwartet",
    [
        ({"BUG": 1}, "Bugs"),
        ({"VULNERABILITY": 1}, "Schwachstellen"),
        ({"BLOCKER": 1}, "BLOCKER"),
        ({"CRITICAL": 1}, "CRITICAL"),
        ({"HOTSPOTS": 1}, "Hotspots"),
    ],
)
def test_hart_jedes_kriterium_ist_einzeln_rot(stand, erwartet):
    fehler = _lauf(FakeApi(stand=stand))
    assert len(fehler) == 1
    assert erwartet in fehler[0]


@pytest.mark.parametrize(
    "stand, erwartet",
    [
        ({"BUG": 1}, "Bugs"),
        ({"VULNERABILITY": 1}, "Schwachstellen"),
        ({"BLOCKER": 1}, "BLOCKER"),
        ({"CRITICAL": 1}, "CRITICAL"),
        ({"HOTSPOTS": 1}, "Hotspots"),
    ],
)
def test_pr_neuer_fund_gegenueber_main_ist_rot(stand, erwartet):
    # main hat den Bestand (0), der PR bringt einen neuen Fund in dieser Kategorie.
    fehler = _lauf(FakeApi(pr_stand=stand), bezug=PR)
    assert len(fehler) == 1
    assert erwartet in fehler[0]


def test_pr_erhoehung_gegenueber_main_ist_rot_auch_wenn_main_schon_Befunde_hat():
    api = FakeApi(stand={"BUG": 2}, pr_stand={"BUG": 3})
    fehler = _lauf(api, bezug=PR)
    assert len(fehler) == 1
    assert "Bugs" in fehler[0]


# --- Fehlerfälle: API-Fehler, fehlende oder veraltete Analyse sind rot ---------------------------


@pytest.mark.parametrize("pfad", ["api/issues/search", "api/hotspots/search", "api/ce/task"])
def test_api_fehler_ist_rot(pfad):
    assert _lauf(FakeApi(fehler_bei=pfad)) != []


def test_antwort_ohne_zaehler_ist_rot():
    assert _lauf(FakeApi(antwort_ohne="api/issues/search")) != []
    assert _lauf(FakeApi(antwort_ohne="api/hotspots/search")) != []


def test_fehlgeschlagene_analyse_ist_rot():
    assert _lauf(FakeApi(ce_status="FAILED")) != []
    assert _lauf(FakeApi(ce_status="CANCELED")) != []


def test_unbekannter_task_status_ist_rot():
    assert _lauf(FakeApi(ce_status="WARTET")) != []


def test_analyse_noch_nicht_fertig_wird_nach_wartezeit_rot():
    api = FakeApi(ce_status="IN_PROGRESS")
    fehler = _lauf(api, warten=_warten)
    assert len(fehler) == 1
    assert "nicht fertig" in fehler[0]


def test_analyse_fertig_nach_dem_Warten_ist_gruen():
    zustaende = iter(["PENDING", "IN_PROGRESS", "SUCCESS"])

    class ErstSpaeterFertig(FakeApi):
        def get(self, pfad, params):
            if pfad == "api/ce/task":
                self.ce_status = next(zustaende)
            return super().get(pfad, params)

    assert _lauf(ErstSpaeterFertig()) == []


def test_fehlende_analyse_im_zweig_ist_rot():
    assert _lauf(FakeApi(analysen_leer=True)) != []


def test_veraltete_analyse_ist_rot():
    # Neuer Lauf auf dem Zweig existiert schon: der Stand dieses Commits wird nicht geprüft.
    fehler = _lauf(FakeApi(neueste_analyse="ANDERE"))
    assert len(fehler) == 1
    assert "veraltet" in fehler[0]


def test_pr_prueft_die_neueste_analyse_nicht_ueber_die_api():
    # project_analyses/search ignoriert den Parameter pullRequest und liefert die Analysen von main.
    # Auf PRs bindet deshalb die fertige Task dieses Laufs; der Vergleich mit der neuesten Analyse entfällt.
    api = FakeApi(neueste_analyse="ANDERE")
    assert _lauf(api, bezug=PR) == []
    assert not [p for pfad, p in api.aufrufe if pfad == "api/project_analyses/search"]


def test_pr_ohne_analyse_id_der_task_ist_rot():
    class OhneAnalyse(FakeApi):
        def get(self, pfad, params):
            antwort = super().get(pfad, params)
            if pfad == "api/ce/task":
                del antwort["task"]["analysisId"]
            return antwort

    assert _lauf(OhneAnalyse(), bezug=PR) != []


# --- Hilfsfunktionen: Projekt, Report, HTTP-Abbildung ---------------------------------------------


def test_projektschluessel_aus_properties(tmp_path):
    datei = tmp_path / "sonar-project.properties"
    datei.write_text("sonar.organization=x\nsonar.projectKey=marmer_knowledge-distillery\n")
    assert sb.projektschluessel(datei) == PROJEKT


def test_projektschluessel_fehlt_ist_rot(tmp_path):
    datei = tmp_path / "sonar-project.properties"
    datei.write_text("sonar.organization=x\n")
    with pytest.raises(sb.SonarFehler):
        sb.projektschluessel(datei)


def test_report_ohne_task_id_ist_rot(tmp_path):
    datei = tmp_path / "report-task.txt"
    datei.write_text("projectKey=x\nserverUrl=https://sonarcloud.io\n")
    with pytest.raises(sb.SonarFehler):
        sb.lese_report(datei)


def test_fehlender_report_ist_rot(tmp_path):
    with pytest.raises(sb.SonarFehler):
        sb.lese_report(tmp_path / "gibt-es-nicht.txt")


def test_http_fehler_wird_zu_sonarfehler_ohne_token(monkeypatch):
    def kaputt(*_args, **_kw):
        raise urllib.error.HTTPError("u", 401, "Unauthorized", {}, io.BytesIO(b""))

    monkeypatch.setattr(sb, "urlopen", kaputt)
    api = sb.SonarApi("https://sonarcloud.io", "GEHEIM-TOKEN")
    with pytest.raises(sb.SonarFehler) as info:
        api.get("api/issues/search", {})
    assert "401" in str(info.value)
    assert "GEHEIM-TOKEN" not in str(info.value)


def test_netzfehler_wird_zu_sonarfehler(monkeypatch):
    def kaputt(*_args, **_kw):
        raise urllib.error.URLError("keine Verbindung")

    monkeypatch.setattr(sb, "urlopen", kaputt)
    api = sb.SonarApi("https://sonarcloud.io", "t")
    with pytest.raises(sb.SonarFehler):
        api.get("api/ce/task", {})


def test_kein_token_ist_rot(monkeypatch, tmp_path):
    monkeypatch.delenv("SONAR_TOKEN", raising=False)
    assert sb.main(["--branch", "main", "--report", str(tmp_path / "x")]) == 1


# --- Verdrahtung in der CI --------------------------------------------------------------------


def test_sonar_yml_prueft_den_bestand_nach_dem_quality_gate():
    workflow = yaml.safe_load((ROOT / ".github" / "workflows" / "sonar.yml").read_text("utf-8"))
    schritte = workflow["jobs"]["sonar"]["steps"]
    namen = [s.get("name", "") for s in schritte]
    gate = namen.index("Quality Gate abwarten")
    bestand = [i for i, s in enumerate(schritte) if "tests/sonar_bestand.py" in s.get("run", "")]
    assert bestand, "Bestands-Gate fehlt in sonar.yml"
    assert bestand[0] > gate
    assert not schritte[bestand[0]].get("continue-on-error")
    assert "SONAR_TOKEN" in schritte[bestand[0]].get("env", {})
