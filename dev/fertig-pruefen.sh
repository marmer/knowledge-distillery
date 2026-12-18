#!/usr/bin/env bash
# Prüft mechanisch das Abschlusskriterium eines Agentenauftrags: der PR ist MERGED (gh api, Feld merged) und der
# Worktree ist sauber (git status --porcelain leer). Der Worktree ist optional; ohne Pfad prüft das Skript nur den
# PR-Teil. Nur Lesezugriffe, keine Änderung an PR, Ticket oder Worktree.
#
# Aufruf: dev/fertig-pruefen.sh <pr-nummer> [worktree-pfad]
# Ausgabe: je Kriterium eine Zeile OK oder FEHLT.
# Exit: 0 wenn alle geprüften Kriterien erfüllt sind, 1 wenn eines FEHLT, 2 bei Aufruf- oder Nutzungsfehler.
set -euo pipefail

aufruf() {
  echo "Aufruf: dev/fertig-pruefen.sh <pr-nummer> [worktree-pfad]" >&2
  exit 2
}

[ "$#" -ge 1 ] && [ "$#" -le 2 ] || aufruf
pr="$1"
worktree="${2:-}"
[[ "$pr" =~ ^[0-9]+$ ]] || aufruf

fehlt=0

pr_pruefen() {
  local gemergt
  if ! gemergt=$(gh api "repos/marmer/knowledge-distillery/pulls/$pr" --jq .merged 2>/dev/null); then
    echo "PR #$pr MERGED: FEHLT (gh api nicht abfragbar; Netz oder Rechte?)"
    fehlt=1
  elif [ "$gemergt" = "true" ]; then
    echo "PR #$pr MERGED: OK"
  else
    echo "PR #$pr MERGED: FEHLT (noch nicht gemergt)"
    fehlt=1
  fi
}

worktree_pruefen() {
  local stand
  if ! stand=$(git -C "$worktree" status --porcelain 2>/dev/null); then
    echo "Worktree $worktree sauber: FEHLT (kein Git-Worktree unter diesem Pfad)"
    fehlt=1
  elif [ -z "$stand" ]; then
    echo "Worktree $worktree sauber: OK"
  else
    echo "Worktree $worktree sauber: FEHLT ($(grep -c '' <<<"$stand") Einträge in git status --porcelain)"
    fehlt=1
  fi
}

pr_pruefen
if [ -n "$worktree" ]; then
  worktree_pruefen
fi

if [ "$fehlt" -eq 0 ]; then
  echo "Ergebnis: Abschlusskriterium erfüllt"
  exit 0
fi
echo "Ergebnis: Abschlusskriterium nicht erfüllt" >&2
exit 1
