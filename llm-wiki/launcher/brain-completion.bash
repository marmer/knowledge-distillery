# brain-completion-version: 5
# Bash-Completion für ./brain (Glossar: Completion). Statische Befehlsliste, feste Optionen je Befehl;
# startet nie einen Container. Die Host-Hälfte von ./brain installiert diese Datei nach
# ${XDG_DATA_HOME:-$HOME/.local/share}/bash-completion/completions/brain.
# Die Befehlsliste muss den Schlüsseln der Befehlstabelle (llm-wiki/src/befehlstabelle.ts) plus „test“ entsprechen
# (Test llm-wiki/test/completion.test.ts); Optionen müssen im usage-Text von ./brain stehen.

_brain_befehle="anlegen einrichten arc42-pruefragen fassungen auszug transkription liste port portal pruefen hinweise aufbereiten kennzahlen marken-kennung marken-umbenennen migrieren repo-einrichten protokoll schema skill stubs suche vergleich typecheck stil mutation ui sicherheit test"

# Feste Optionen je Befehl.
_brain_optionen() {
  case "$1" in
    fassungen) echo "--extern --nur-zuordnen --offen --bekannte --kennung" ;;
    auszug) echo "--stellen --stelle" ;;
    pruefen | hinweise) echo "--geaendert" ;;
    anlegen) echo "--engine-quelle --name --port" ;;
    einrichten) echo "--name --port" ;;
    liste) echo "--json" ;;
    ui) echo "--env" ;;
    suche) echo "--max" ;;
    stil) echo "--korrigieren" ;;
    mutation) echo "--wochen --aus --inkrementell" ;;
    test) echo "--host" ;;
  esac
}

# Engine-Skills: BRAIN_COMPLETION_ENGINE_SKILLS (Ordner mit <skill>/SKILL.md) übersteuert die Suche. Sonst ab dem
# aktuellen Ordner aufwärts .brain/engine.yaml (Feld pfad) → <pfad>/llm-wiki/skills; ohne Engine-Datei gilt
# ./llm-wiki/skills (man steht im Engine-Repo).
_brain_engine_skills_ordner() {
  if [ -n "${BRAIN_COMPLETION_ENGINE_SKILLS:-}" ]; then
    echo "$BRAIN_COMPLETION_ENGINE_SKILLS"
    return 0
  fi
  local dir="$PWD" pfad
  while :; do
    if [ -f "$dir/.brain/engine.yaml" ]; then
      pfad="$(sed -n 's/^pfad:[[:space:]]*//p' "$dir/.brain/engine.yaml" | head -n 1)"
      [ -n "$pfad" ] && echo "$pfad/llm-wiki/skills" && return 0
      break
    fi
    [ "$dir" = "/" ] && break
    dir="$(dirname "$dir")"
  done
  [ -d "$PWD/llm-wiki/skills" ] && echo "$PWD/llm-wiki/skills"
  return 0
}

# Eigene Brain-Skills: BRAIN_COMPLETION_BRAIN_SKILLS übersteuert; sonst .claude/skills des Brains (Ordner mit
# Engine-Datei, gefunden wie oben) bzw. des aktuellen Ordners.
_brain_eigene_skills_ordner() {
  if [ -n "${BRAIN_COMPLETION_BRAIN_SKILLS:-}" ]; then
    echo "$BRAIN_COMPLETION_BRAIN_SKILLS"
    return 0
  fi
  local dir="$PWD"
  while :; do
    [ -f "$dir/.brain/engine.yaml" ] && echo "$dir/.claude/skills" && return 0
    [ "$dir" = "/" ] && break
    dir="$(dirname "$dir")"
  done
  echo "$PWD/.claude/skills"
}

# Namen der Unterordner mit SKILL.md (Softlinks auf Ordner zählen mit).
_brain_skill_namen() {
  local ordner="$1" d
  [ -d "$ordner" ] || return 0
  for d in "$ordner"/*/; do
    [ -f "${d}SKILL.md" ] && basename "$d"
  done
  return 0
}

_brain_skills() {
  { _brain_skill_namen "$(_brain_engine_skills_ordner)"; _brain_skill_namen "$(_brain_eigene_skills_ordner)"; } | sort -u
}

# Brain-Namen aus der Registry: BRAIN_REGISTRY, sonst die Nutzer-Registry. Die Engine schreibt je Eigenschaft eine
# Zeile (JSON.stringify mit Einrückung); gelesen wird mit sed/grep, ohne jq und python3.
_brain_registry_datei() {
  echo "${BRAIN_REGISTRY:-${XDG_CONFIG_HOME:-$HOME/.config}/brain-engine/registry.json}"
}

_brain_ui_namen() {
  local datei
  datei="$(_brain_registry_datei)"
  [ -f "$datei" ] || return 0
  grep -E '^[[:space:]]*"name"[[:space:]]*:[[:space:]]*"' "$datei" |
    sed -E 's/^[[:space:]]*"name"[[:space:]]*:[[:space:]]*"([^"]*)".*/\1/'
  return 0
}

# Hängt die Namen aus stdin, die mit $1 beginnen, an COMPREPLY. Die Namen stammen aus Ordnern bzw. Dateien und sind
# nicht vertrauenswürdig: nie durch compgen -W (erneute Shell-Expansion), nur als Text vergleichen.
_brain_filtere() {
  local cur="$1" n
  while IFS= read -r n; do
    [[ "$n" == "$cur"* ]] && COMPREPLY+=("$n")
  done
  return 0
}

_brain_completion() {
  local cur="${COMP_WORDS[COMP_CWORD]}"
  COMPREPLY=()
  if [ "$COMP_CWORD" -eq 1 ]; then
    mapfile -t COMPREPLY < <(compgen -W "$_brain_befehle" -- "$cur")
    return 0
  fi
  local befehl="${COMP_WORDS[1]}"
  if [[ "$cur" == -* ]]; then
    mapfile -t COMPREPLY < <(compgen -W "$(_brain_optionen "$befehl")" -- "$cur")
    return 0
  fi
  case "$befehl" in
    skill) _brain_filtere "$cur" < <(_brain_skills) ;;
    ui) _brain_filtere "$cur" < <(_brain_ui_namen) ;;
    anlegen) mapfile -t COMPREPLY < <(compgen -f -- "$cur") ;;
  esac
  return 0
}

complete -o filenames -F _brain_completion brain ./brain
