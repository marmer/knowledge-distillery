#!/usr/bin/env bash
# Schliesst einen MR ab: Merge (bei 405 hoechstens fuenf Versuche), Ticket nur bei state: merged schliessen,
# lokales main per ff auf origin/main ziehen (dort, wo main ausgecheckt ist; auch aus Worktrees). Worktree-Entfernung und Agentenstopp bleiben beim Aufrufer.
# Aufruf: tests/mr-abschliessen.sh <mr> <ticket>
set -u
[ $# -eq 2 ] || { echo "Aufruf: $0 <mr> <ticket>" >&2; exit 2; }
mr=$1
ticket=$2
pause=${MR_ABSCHLIESSEN_PAUSE:-5}

for versuch in 1 2 3 4 5; do
  glab mr merge "$mr" --yes && break
  [ "$versuch" -lt 5 ] && sleep "$pause"
done

if ! glab mr view "$mr" | grep -Eq '^state:[[:space:]]+merged$'; then
  echo "MR $mr ist nicht merged; Ticket $ticket bleibt offen." >&2
  exit 1
fi

glab issue close "$ticket"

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
