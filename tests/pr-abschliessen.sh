#!/usr/bin/env bash
# Schliesst einen PR ab: Auto-Merge anschalten (Squash), auf state MERGED warten, Ticket nur bei MERGED schliessen,
# lokales main per ff auf origin/main ziehen (dort, wo main ausgecheckt ist; auch aus Worktrees). Worktree-Entfernung und Agentenstopp bleiben beim Aufrufer.
# Den Merge selbst uebernimmt GitHub (Auto-Merge, sobald der Required Check ci-ok gruen ist); das Skript wartet nur.
# Aufruf: tests/pr-abschliessen.sh <pr> <ticket>
# Umgebung: PR_ABSCHLIESSEN_PAUSE (Sekunden zwischen Abfragen, Standard 15), PR_ABSCHLIESSEN_VERSUCHE (Standard 120, also etwa 30 Minuten)
set -euo pipefail
[ $# -eq 2 ] || { echo "Aufruf: $0 <pr> <ticket>" >&2; exit 2; }
pr=$1
ticket=$2
pause=${PR_ABSCHLIESSEN_PAUSE:-15}
versuche=${PR_ABSCHLIESSEN_VERSUCHE:-120}

zustand=""
auto_merge_gesetzt=0
for ((versuch = 1; versuch <= versuche; versuch++)); do
  zustand=$(gh pr view "$pr" --json state --jq .state) || {
    echo "Zustand von PR $pr nicht abfragbar; Ticket $ticket bleibt offen." >&2
    exit 1
  }
  [ "$zustand" = "OPEN" ] || break
  if [ "$auto_merge_gesetzt" = 0 ]; then
    if ! gh pr merge "$pr" --auto --squash; then
      # Nur "Auto-Merge ist schon aktiv" ist harmlos (gh meldet dann einen Fehler); alles andere ist ein Abbruch.
      # Eine fehlgeschlagene Abfrage (Netz, Rechte) ist etwas anderes als "Auto-Merge nicht aktiv".
      if ! aktiv=$(gh pr view "$pr" --json autoMergeRequest --jq '.autoMergeRequest != null'); then
        echo "Auto-Merge fuer PR $pr liess sich nicht anschalten und der Auto-Merge-Stand ist nicht abfragbar (Netz oder Rechte?); Ticket $ticket bleibt offen." >&2
        exit 1
      fi
      if [ "$aktiv" != "true" ]; then
        echo "Auto-Merge fuer PR $pr liess sich nicht anschalten; Ticket $ticket bleibt offen." >&2
        exit 1
      fi
    fi
    auto_merge_gesetzt=1
  fi
  if [ "$versuch" -lt "$versuche" ]; then sleep "$pause"; fi
done

if [ "$zustand" != "MERGED" ]; then
  echo "PR $pr ist nicht merged (Zustand: ${zustand:-unbekannt}); Ticket $ticket bleibt offen." >&2
  exit 1
fi

# Schlaegt das Schliessen fehl, wird trotzdem main gezogen; der Fehler bleibt aber im Exit-Status und in der Meldung.
ticket_fehler=0
if ! gh issue close "$ticket"; then
  echo "PR $pr ist merged, aber Ticket $ticket wurde nicht geschlossen (gh issue close fehlgeschlagen); von Hand schliessen." >&2
  ticket_fehler=1
fi

# Ab hier ist das Ticket geschlossen; Fehler beim Ziehen von main werden entsprechend gemeldet.
if ! git fetch -q origin main; then
  echo "Ticket $ticket ist geschlossen, aber git fetch origin main ist fehlgeschlagen (Netz?); main wurde nicht gezogen. Danach von Hand: git fetch origin main und main per ff nachziehen." >&2
  exit 1
fi
# Wo ist main ausgecheckt? (Hauptklon oder anderer Worktree; sonst nirgends)
main_pfad=$(git worktree list --porcelain | awk '/^worktree /{p=substr($0,10)} $0=="branch refs/heads/main"{print p; exit}')
if [ -z "$main_pfad" ]; then
  if ! git fetch -q origin main:main; then
    echo "Ticket $ticket ist geschlossen, aber main liess sich nicht auf origin/main ziehen (git fetch origin main:main fehlgeschlagen); von Hand klaeren." >&2
    exit 1
  fi
elif ! git -C "$main_pfad" merge -q --ff-only origin/main; then
  # Pfad fuer die Meldung in einfache Anfuehrungszeichen setzen, damit der Befehl kopierbar bleibt
  pfad_q="'${main_pfad//\'/\'\\\'\'}'"
  echo "Ticket $ticket ist geschlossen, aber main in $main_pfad wurde nicht gezogen (ff nicht moeglich, z. B. lokale Aenderungen). Dort klaeren: git -C $pfad_q merge --ff-only origin/main" >&2
  exit 1
fi
exit "$ticket_fehler"
