#!/usr/bin/env python3
"""Prüft die Ausnahmeliste des Image-Scans (.trivyignore.yaml, ADR 0010, Ticket #435).

Jede Ausnahme muss auf die betroffene Komponente eingeschränkt sein (paths oder purls), sonst
unterdrückt sie die Kennung im ganzen Image oder Repo. Außerdem braucht jede eine Begründung (statement) und ein Ablaufdatum (expired_at, höchstens
MAX_TAGE Tage in der Zukunft, nicht abgelaufen). Trivy ignoriert abgelaufene Einträge von selbst, dann
kehrt der Fund zurück; die Prüfung nennt den Grund vorher beim Namen. Eine einfache .trivyignore
(ohne Begründung und Ablauf) wird abgelehnt, weil sie die Regel umgehen würde.

Der Parser versteht nur die hier dokumentierte Teilmenge von YAML und lehnt alles andere ab (keine
Abhängigkeit, läuft auf jedem Runner mit python3). Aufruf: trivyignore-pruefen.py [datei] [--heute JJJJ-MM-TT]
Exit 0 = in Ordnung, 1 = Verstöße (Zeile für Zeile auf stderr), 2 = Aufruffehler.
"""

from __future__ import annotations

import datetime
import re
import sys
from pathlib import Path

MAX_TAGE = 90
MIN_BEGRUENDUNG = 15
ABSCHNITTE = ("vulnerabilities", "misconfigurations", "secrets", "licenses")
FELDER = ("id", "paths", "purls", "statement", "expired_at")

KOPF = re.compile(r"^(\w+):\s*(\[\])?\s*$")
EINTRAG = re.compile(r"^  - id:\s*(.*?)\s*$")
FELD = re.compile(r"^    (\w+):\s*(.*?)\s*$")
PFAD = re.compile(r"^      - (.+?)\s*$")


def _skalar(roh: str) -> str:
    roh = roh.strip()
    if len(roh) >= 2 and roh[0] == roh[-1] and roh[0] in "\"'":
        return roh[1:-1].strip()
    return roh


def pruefe(text: str, heute: datetime.date) -> list[str]:
    fehler: list[str] = []
    abschnitt = None
    eintrag: dict | None = None

    def abschliessen() -> None:
        if eintrag is None:
            return
        kopf = f"Zeile {eintrag['zeile']}: {eintrag['id'] or '(ohne id)'}"
        if not eintrag["id"]:
            fehler.append(f"{kopf}: id fehlt")
        if not eintrag["listen"]:
            fehler.append(
                f"{kopf}: Einschränkung fehlt (paths: oder purls: mit mindestens einem Eintrag)"
            )
        begruendung = eintrag.get("statement", "")
        if len(begruendung) < MIN_BEGRUENDUNG:
            fehler.append(
                f"{kopf}: Begründung (statement) fehlt oder ist kürzer als {MIN_BEGRUENDUNG} Zeichen"
            )
        ablauf = eintrag.get("expired_at", "")
        if not ablauf:
            fehler.append(f"{kopf}: Ablaufdatum (expired_at) fehlt")
            return
        try:
            datum = datetime.date.fromisoformat(ablauf)
        except ValueError:
            fehler.append(f"{kopf}: expired_at '{ablauf}' ist kein Datum (JJJJ-MM-TT)")
            return
        if datum < heute:
            fehler.append(
                f"{kopf}: Ausnahme ist seit {datum} abgelaufen; Fund beheben oder neu begründen"
            )
        elif (datum - heute).days > MAX_TAGE:
            fehler.append(
                f"{kopf}: expired_at {datum} liegt mehr als {MAX_TAGE} Tage in der Zukunft"
            )

    in_pfaden = False
    for nr, zeile in enumerate(text.splitlines(), start=1):
        if not zeile.strip() or zeile.lstrip().startswith("#"):
            continue
        if "\t" in zeile:
            fehler.append(f"Zeile {nr}: Tabulator nicht erlaubt")
            continue
        if (m := KOPF.match(zeile)) and not zeile.startswith(" "):
            abschliessen()
            eintrag = None
            if m.group(1) not in ABSCHNITTE:
                fehler.append(f"Zeile {nr}: unbekannter Abschnitt '{m.group(1)}'")
            abschnitt = m.group(1)
            in_pfaden = False
        elif m := EINTRAG.match(zeile):
            if abschnitt is None:
                fehler.append(f"Zeile {nr}: Eintrag außerhalb eines Abschnitts")
            if eintrag is not None:
                abschliessen()
            eintrag = {"zeile": nr, "id": _skalar(m.group(1)), "listen": 0}
            in_pfaden = False
        elif eintrag is not None and (m := FELD.match(zeile)):
            name, wert = m.group(1), _skalar(m.group(2))
            if name not in FELDER or name == "id":
                fehler.append(f"Zeile {nr}: unbekanntes Feld '{name}'")
            elif name in ("paths", "purls"):
                in_pfaden = True
            else:
                in_pfaden = False
                if name in eintrag:
                    fehler.append(f"Zeile {nr}: Feld '{name}' doppelt")
                eintrag[name] = wert
        elif eintrag is not None and in_pfaden and PFAD.match(zeile):
            eintrag["listen"] += 1
        else:
            fehler.append(f"Zeile {nr}: nicht erlaubte Syntax: {zeile.strip()}")
    if eintrag is not None:
        abschliessen()
    return fehler


def main(argv: list[str]) -> int:
    args = argv[1:]
    heute = datetime.date.today()
    if "--heute" in args:
        i = args.index("--heute")
        try:
            heute = datetime.date.fromisoformat(args[i + 1])
        except (IndexError, ValueError):
            print("--heute erwartet ein Datum JJJJ-MM-TT", file=sys.stderr)
            return 2
        del args[i : i + 2]
    if len(args) > 1:
        print(__doc__, file=sys.stderr)
        return 2
    datei = Path(args[0] if args else ".trivyignore.yaml")
    fehler: list[str] = []
    einfach = datei.parent / ".trivyignore"
    if einfach.exists():
        fehler.append(
            f"{einfach}: einfache .trivyignore ist nicht erlaubt (keine Begründung, kein Ablauf); "
            "Ausnahmen gehören nach .trivyignore.yaml"
        )
    if datei.exists():
        fehler += [f"{datei}: {f}" for f in pruefe(datei.read_text(encoding="utf-8"), heute)]
    for f in fehler:
        print(f, file=sys.stderr)
    return 1 if fehler else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
