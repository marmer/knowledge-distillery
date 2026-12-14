#!/usr/bin/env bash
# Schliesst einen PR ab: Auto-Merge anschalten (Squash), auf state MERGED warten, Ticket nur bei MERGED schliessen,
# lokales main per ff auf origin/main ziehen (dort, wo main ausgecheckt ist; auch aus Worktrees). Worktree-Entfernung und Agentenstopp bleiben beim Aufrufer.
# Den Merge selbst uebernimmt GitHub (Auto-Merge, sobald der Required Check ci-ok gruen ist); das Skript wartet nur.
# Aufruf: tests/pr-abschliessen.sh <pr> <ticket>
# Umgebung: PR_ABSCHLIESSEN_PAUSE (Sekunden zwischen Abfragen, Standard 15), PR_ABSCHLIESSEN_VERSUCHE (Standard 120, also etwa 30 Minuten)
set -u
[ $# -eq 2 ] || { echo "Aufruf: $0 <pr> <ticket>" >&2; exit 2; }
pr=$1
ticket=$2
pause=${PR_ABSCHLIESSEN_PAUSE:-15}
versuche=${PR_ABSCHLIESSEN_VERSUCHE:-120}

zustand=""
auto_merge_gesetzt=0
for ((versuch = 1; versuch <= versuche; versuch++)); do
  zustand=$(gh pr view "$pr" --json state --jq .state)
  [ "$zustand" = "OPEN" ] || break
  if [ "$auto_merge_gesetzt" = 0 ]; then
    # Schlaegt fehl, wenn Auto-Merge schon aktiv ist; entscheidend bleibt der Zustand des PR.
    gh pr merge "$pr" --auto --squash || true
    auto_merge_gesetzt=1
  fi
  [ "$versuch" -lt "$versuche" ] && sleep "$pause"
done

if [ "$zustand" != "MERGED" ]; then
  echo "PR $pr ist nicht merged (Zustand: ${zustand:-unbekannt}); Ticket $ticket bleibt offen." >&2
  exit 1
fi

gh issue close "$ticket"

git fetch -q origin main || exit 1
# Wo ist main ausgecheckt? (Hauptklon oder anderer Worktree; sonst nirgends)
main_pfad=$(git worktree list --porcelain | awk '/^worktree /{p=substr($0,10)} $0=="branch refs/heads/main"{print p; exit}')
if [ -z "$main_pfad" ]; then
  git fetch -q origin main:main
elif ! git -C "$main_pfad" merge -q --ff-only origin/main; then
  # Pfad fuer die Meldung in einfache Anfuehrungszeichen setzen, damit der Befehl kopierbar bleibt
  pfad_q="'${main_pfad//\'/\'\\\'\'}'"
  echo "Ticket $ticket ist geschlossen, aber main in $main_pfad wurde nicht gezogen (ff nicht moeglich, z. B. lokale Aenderungen). Dort klaeren: git -C $pfad_q merge --ff-only origin/main" >&2
  exit 1
fi
