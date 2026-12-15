"""Klassifiziert die im Pull Request geänderten Dateien für die Gate-Pipeline (Ticket #29, ADR 0010).

Der Job `changes` in .github/workflows/ci.yml füttert das Skript mit den von `git diff --name-only`
gemeldeten Pfaden (eine pro Zeile auf stdin) und dem Event-Namen. Es entscheidet, ob die teuren Jobs
(tests, host, images, image-scan, sonar) laufen müssen, und gibt `true` oder `false` auf stdout aus.

Allowlist statt Blocklist: Bei `pull_request` entfällt der volle Lauf nur, wenn ALLE geänderten Pfade
auf UEBERSPRINGBARE_PFADSMUSTER passen; jeder andere Pfad — auch ein neuer oder unbekannter — verlangt
den vollen Lauf. Alle anderen Events (push auf main, Wochenlauf, Handlauf) laufen immer vollständig.
Die eigenständigen Läufe der Sicherheits-Workflows (security.yml, image-scan.yml, sonar.yml) sind davon
unberührt; gesteuert wird nur ihre Aufrufstelle in ci.yml.
"""

from __future__ import annotations

import argparse
import sys

# Allowlist der Gate-Pipeline (Ticket #29, ADR 0010): Pfade, deren Änderung allein den vollen Lauf
# der teuren Jobs entfallen lassen darf. Eng halten: tests/test_klassifizieren.py erzwingt, dass kein
# Test und kein Werkzeug Dateien unter diesen Pfaden liest. Bewusst nicht dabei: README.md (liest
# tests/test_brain_ui_image.py), skills, Vorlage, Fixtures, Beispiele, .github, Dockerfiles,
# Lockfiles, tests und ./brain (Ticket #29).
UEBERSPRINGBARE_PFADSMUSTER: tuple[str, ...] = ("docs/",)


def _ist_ueberspringbar(pfad: str) -> bool:
    """Ein Muster mit "/" am Ende deckt den ganzen Ordner ab, sonst muss der Pfad exakt passen."""
    return any(
        pfad.startswith(muster) if muster.endswith("/") else pfad == muster
        for muster in UEBERSPRINGBARE_PFADSMUSTER
    )


def volllauf(event: str, pfade: list[str]) -> bool:
    """Ob die teuren Jobs laufen müssen; nur bei pull_request mit ausschließlich überspringbaren Pfaden nicht."""
    if event != "pull_request":
        return True  # Push auf main, Wochenlauf und Handlauf laufen immer vollständig.
    if not pfade:
        return True  # Leerer oder fehlgeschlagener Diff: vorsichtshalber voll.
    return not all(_ist_ueberspringbar(pfad) for pfad in pfade)


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Liest geänderte Dateipfade (eine pro Zeile, stdin) und meldet true/false, ob die teuren "
            "Jobs der Gate-Pipeline laufen müssen."
        )
    )
    parser.add_argument(
        "--event",
        required=True,
        help="Name des GitHub-Events (z. B. pull_request, push); nur pull_request wird klassifiziert.",
    )
    args = parser.parse_args()
    pfade = [zeile.strip() for zeile in sys.stdin if zeile.strip()]
    print("true" if volllauf(args.event, pfade) else "false")
    return 0


if __name__ == "__main__":
    sys.exit(main())
