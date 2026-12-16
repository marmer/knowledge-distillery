#!/usr/bin/env python3
"""Bestands-Gate der SonarCloud-Analyse (Ticket #30, Spec #20).

Das Quality Gate "Sonar way" gilt nur für neuen Code. Dieses Skript prüft zusätzlich den Gesamtbestand
per SonarCloud-Web-API und läuft als Schritt in .github/workflows/sonar.yml nach dem Quality Gate, damit
ci-ok rot wird, wenn er scheitert. Geprüft wird:

- Zuerst, dass die Analyse DIESES Laufs fertig ist: die Task-ID aus .scannerwork/report-task.txt muss auf
  SUCCESS stehen, und auf Zweigen muss ihre Analyse die neueste des Zweigs sein (auf PRs entfällt dieser
  Vergleich, weil die API den PR-Parameter dort ignoriert; die fertige Task des Laufs bindet den PR). Veraltete
  Stände werden nie geprüft. Fehlt die Analyse, ist sie fehlgeschlagen oder ist die API nicht erreichbar,
  ist das Ergebnis rot.
- Auf main (und bei jedem anderen Zweig-Lauf): 0 offene Bugs, 0 offene Schwachstellen, 0 offene Funde mit
  Schwere BLOCKER, 0 mit Schwere CRITICAL, 0 ungeprüfte Security Hotspots (Status TO_REVIEW).
- Auf Pull Requests (`--pr`): Behebungen, die noch nicht auf main sind, dürfen den PR nicht dauerhaft
  blockieren. Darum wird der PR-Stand gegen den Stand von main verglichen (Nicht-Verschlechterung): jede
  der fünf Zahlen darf nicht über dem Wert von main liegen. Der PR, der den Bestand senkt, ist grün; der PR,
  der einen neuen Fund in den Bestand bringt, ist rot. Die harte Null gilt dann auf main, nach dem Merge.

Der Token kommt aus SONAR_TOKEN (nur aus der Umgebung, er erscheint in keiner Ausgabe), das Projekt aus
sonar-project.properties. Aufruf: sonar_bestand.py (--branch NAME | --pr NUMMER)
[--properties DATEI] [--report DATEI]. Exit 0 = Bestand in Ordnung, 1 = rot (Befund oder Fehler, je Zeile auf
stderr), 2 = Aufruffehler.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import time
import urllib.error
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

STANDARD_URL = "https://sonarcloud.io"
STANDARD_PROPERTIES = "sonar-project.properties"
STANDARD_REPORT = ".scannerwork/report-task.txt"
MAIN = "main"
WARTEN_VERSUCHE = 120
WARTEN_INTERVALL = 5
HTTP_TIMEOUT = 30

# Namen der Kriterien; sie erscheinen so in den Befundzeilen.
BUGS = "Bugs"
SCHWACHSTELLEN = "Schwachstellen"
BLOCKER = "BLOCKER"
CRITICAL = "CRITICAL"
HOTSPOTS = "Hotspots ungeprüft"
KRITERIEN = (BUGS, SCHWACHSTELLEN, BLOCKER, CRITICAL, HOTSPOTS)


class SonarFehler(Exception):
    """Jeder Fehler, der die Prüfung rot macht: API, Report, fehlende oder veraltete Analyse."""


class SonarApi:
    """Minimaler Client der SonarCloud-Web-API (nur GET, Token als Basic-Auth-Benutzername)."""

    def __init__(self, server_url: str, token: str):
        self._basis = server_url.rstrip("/")
        self._kopf = "Basic " + base64.b64encode(f"{token}:".encode()).decode()

    def get(self, pfad: str, params: dict[str, str]) -> dict:
        url = f"{self._basis}/{pfad}?{urlencode(params)}"
        anfrage = Request(url, headers={"Authorization": self._kopf})
        try:
            with urlopen(anfrage, timeout=HTTP_TIMEOUT) as antwort:
                roh = antwort.read()
        except urllib.error.HTTPError as fehler:
            raise SonarFehler(f"API {pfad}: HTTP {fehler.code}") from None
        except (urllib.error.URLError, OSError) as fehler:
            raise SonarFehler(f"API {pfad}: keine Verbindung ({type(fehler).__name__})") from None
        try:
            daten = json.loads(roh)
        except ValueError:
            raise SonarFehler(f"API {pfad}: Antwort ist kein JSON") from None
        if not isinstance(daten, dict):
            raise SonarFehler(f"API {pfad}: Antwort hat nicht die erwartete Form")
        return daten


def projektschluessel(datei: Path) -> str:
    try:
        zeilen = datei.read_text(encoding="utf-8").splitlines()
    except OSError:
        raise SonarFehler(f"{datei} nicht lesbar") from None
    for zeile in zeilen:
        if zeile.startswith("sonar.projectKey="):
            schluessel = zeile.split("=", 1)[1].strip()
            if schluessel:
                return schluessel
    raise SonarFehler(f"sonar.projectKey fehlt in {datei}")


def lese_report(datei: Path) -> dict[str, str]:
    """Liest den Report des Scanners (key=value je Zeile) und verlangt Task-ID und Server."""
    try:
        zeilen = datei.read_text(encoding="utf-8").splitlines()
    except OSError:
        raise SonarFehler(f"Scanner-Report {datei} fehlt: die Analyse lief nicht durch") from None
    report = dict(z.split("=", 1) for z in zeilen if "=" in z)
    for feld in ("ceTaskId", "serverUrl"):
        if not report.get(feld):
            raise SonarFehler(f"Scanner-Report ohne {feld}")
    return report


def _zahl(antwort: dict, *pfad: str) -> int:
    wert = antwort
    for schluessel in pfad:
        if not isinstance(wert, dict) or schluessel not in wert:
            raise SonarFehler(f"Antwort ohne {'.'.join(pfad)}")
        wert = wert[schluessel]
    if isinstance(wert, bool) or not isinstance(wert, int) or wert < 0:
        raise SonarFehler(f"{'.'.join(pfad)} ist keine Anzahl")
    return wert


def ce_aufgabe_abwarten(api: SonarApi, task_id: str, warten) -> dict:
    """Wartet, bis die Analyse-Task dieses Laufs fertig ist; sonst rot."""
    for versuch in range(WARTEN_VERSUCHE):
        antwort = api.get("api/ce/task", {"id": task_id})
        task = antwort.get("task")
        if not isinstance(task, dict):
            raise SonarFehler("Antwort ohne task")
        status = task.get("status")
        if status == "SUCCESS":
            return task
        if status in ("FAILED", "CANCELED"):
            raise SonarFehler(f"Analyse-Task steht auf {status}")
        if status not in ("PENDING", "IN_PROGRESS"):
            raise SonarFehler(f"unbekannter Status der Analyse-Task: {status!r}")
        if versuch < WARTEN_VERSUCHE - 1:
            warten(WARTEN_INTERVALL)
    raise SonarFehler("Analyse-Task ist nach der Wartezeit noch nicht fertig")


def neueste_analyse_pruefen(api: SonarApi, projekt: str, bezug: dict[str, str], analyse_id: str):
    antwort = api.get("api/project_analyses/search", {"project": projekt, "ps": "1", **bezug})
    analysen = antwort.get("analyses")
    if not isinstance(analysen, list) or not analysen:
        raise SonarFehler("keine Analyse für diesen Zweig bzw. PR gefunden")
    if not isinstance(analysen[0], dict) or analysen[0].get("key") != analyse_id:
        raise SonarFehler(
            "neueste Analyse ist nicht die dieses Laufs (veraltet oder von einem späteren Lauf überholt)"
        )


def bestand_zaehlen(api: SonarApi, projekt: str, bezug: dict[str, str]) -> dict[str, int]:
    """Offene Funde und ungeprüfte Hotspots des Gesamtbestands im angegebenen Zweig bzw. PR."""
    basis = {"componentKeys": projekt, "resolved": "false", "ps": "1", **bezug}

    def offen(**filter_: str) -> int:
        return _zahl(api.get("api/issues/search", {**basis, **filter_}), "total")

    werte = {
        BUGS: offen(types="BUG"),
        SCHWACHSTELLEN: offen(types="VULNERABILITY"),
        BLOCKER: offen(severities="BLOCKER"),
        CRITICAL: offen(severities="CRITICAL"),
    }
    hotspots = api.get(
        "api/hotspots/search",
        {"projectKey": projekt, "status": "TO_REVIEW", "ps": "1", **bezug},
    )
    werte[HOTSPOTS] = _zahl(hotspots, "paging", "total")
    return werte


def befunde_hart(werte: dict[str, int]) -> list[str]:
    return [f"{name}: {werte[name]} offen (erlaubt: 0)" for name in KRITERIEN if werte[name] > 0]


def befunde_gegen_main(werte: dict[str, int], basis: dict[str, int]) -> list[str]:
    return [
        f"{name}: {werte[name]} im PR, {basis[name]} auf {MAIN} (der PR darf den Bestand nicht erhöhen)"
        for name in KRITERIEN
        if werte[name] > basis[name]
    ]


def pruefe_lauf(
    api: SonarApi, *, projekt: str, task_id: str, bezug: dict[str, str], warten
) -> list[str]:
    """Liefert die Befundzeilen; eine leere Liste heißt grün. Fehler werden zu Befunden, nie verschluckt."""
    try:
        task = ce_aufgabe_abwarten(api, task_id, warten)
        analyse_id = task.get("analysisId")
        if not isinstance(analyse_id, str) or not analyse_id:
            raise SonarFehler("Analyse-Task ohne analysisId")
        if "pullRequest" not in bezug:
            # Auf PRs entfällt der Vergleich: project_analyses/search ignoriert pullRequest und liefert
            # die Analysen von main. Gebunden wird der PR durch die fertige Task dieses Laufs.
            neueste_analyse_pruefen(api, projekt, bezug, analyse_id)
        werte = bestand_zaehlen(api, projekt, bezug)
        if "pullRequest" in bezug:
            basis = bestand_zaehlen(api, projekt, {"branch": MAIN})
            return befunde_gegen_main(werte, basis)
        return befunde_hart(werte)
    except SonarFehler as fehler:
        return [str(fehler)]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Bestands-Gate der SonarCloud-Analyse (#30).")
    ziel = parser.add_mutually_exclusive_group(required=True)
    ziel.add_argument("--branch", help="Zweig der Analyse (main, Wochenlauf, manueller Lauf)")
    ziel.add_argument("--pr", type=int, help="Nummer des Pull Requests")
    parser.add_argument("--properties", default=STANDARD_PROPERTIES)
    parser.add_argument("--report", default=STANDARD_REPORT)
    args = parser.parse_args(argv)

    token = os.environ.get("SONAR_TOKEN", "")
    if not token:
        print(
            "ROT: SONAR_TOKEN fehlt, die Prüfung des Bestands ist nicht möglich.", file=sys.stderr
        )
        return 1

    bezug = {"pullRequest": str(args.pr)} if args.pr is not None else {"branch": args.branch}
    try:
        projekt = projektschluessel(Path(args.properties))
        report = lese_report(Path(args.report))
    except SonarFehler as fehler:
        print(f"ROT: {fehler}", file=sys.stderr)
        return 1

    api = SonarApi(report["serverUrl"], token)
    befunde = pruefe_lauf(
        api, projekt=projekt, task_id=report["ceTaskId"], bezug=bezug, warten=time.sleep
    )
    for zeile in befunde:
        print(f"ROT: {zeile}", file=sys.stderr)
    if befunde:
        return 1
    print(
        f"OK: Gesamtbestand in SonarCloud ({'PR ' + str(args.pr) if args.pr else args.branch}) ohne Befund."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
