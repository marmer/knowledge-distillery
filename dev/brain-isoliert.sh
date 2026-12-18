#!/usr/bin/env bash
# Führt ./brain für Tests und Experimente isoliert aus: temporäres HOME (mktemp -d, danach gelöscht),
# BRAIN_KEINE_COMPLETION=1, DOCKER_CONFIG auf das echte ~/.docker, falls vorhanden. Die Registry der Engine
# (Standard ~/.config/brain-engine/registry.json, überschreibbar über BRAIN_ISOLIERT_REGISTRY) wird vor und nach
# dem Lauf nur gelesen (md5sum). Von den Docker-Containern zählt nur der geschützte Bestand (Namenspräfix
# BRAIN_ISOLIERT_GESCHUETZT, Standard brain-portal), und auch dort nur, was vor dem Lauf existierte: Verschwinden
# oder ein Zustandswechsel ist eine Abweichung. Eine Abweichung bricht laut ab, ohne die Registry-Inhalte auszugeben.
# Ports 39000–39002 sind reserviert und gehen nicht als Argument durch.
#
# Aufruf: dev/brain-isoliert.sh <./brain-Argumente...>   (aus dem Ordner, in dem ./brain liegt)
# Exit: der Exitcode von ./brain; 2 bei Aufruf- oder Nutzungsfehler, 4 bei einer Abweichung (Isolation verletzt).
set -euo pipefail

aufruf() {
  echo "Aufruf: dev/brain-isoliert.sh <./brain-Argumente...> (aus dem Ordner mit ./brain)" >&2
  exit 2
}

[ "$#" -ge 1 ] || aufruf
[ -x ./brain ] || { echo "Kein ausführbares ./brain im aktuellen Ordner." >&2; exit 2; }
for arg in "$@"; do
  if [[ "$arg" =~ (^|[^0-9])3900[0-2]([^0-9]|$) ]]; then
    echo "Fehler: Die Ports 39000–39002 sind reserviert und werden nicht an ./brain übergeben." >&2
    exit 2
  fi
done

echte_home="${HOME:?HOME ist nicht gesetzt}"
registry="${BRAIN_ISOLIERT_REGISTRY:-$echte_home/.config/brain-engine/registry.json}"
docker_bin="${BRAIN_ISOLIERT_DOCKER:-docker}"
geschuetzt="${BRAIN_ISOLIERT_GESCHUETZT:-brain-portal}"

# Nur Lesezugriffe: md5sum liest die Datei, nichts wird geschrieben.
registry_stand() {
  if [ ! -e "$registry" ]; then
    echo "fehlt"
  elif ! sum=$(md5sum < "$registry" 2>/dev/null); then
    echo "unlesbar"
  else
    echo "${sum%% *}"
  fi
}

# Container-Stand ohne Laufzeitwerte (Status wie „Up 3 minutes“ ändert sich von selbst): ID, Name und Zustand.
docker_stand() {
  if ! command -v "$docker_bin" >/dev/null 2>&1; then
    echo "kein-docker"
  elif ! liste=$("$docker_bin" ps -a --no-trunc --format '{{.ID}} {{.Names}} {{.State}}' 2>/dev/null); then
    echo "nicht-erreichbar"
  else
    printf '%s\n' "$liste" | sort
  fi
}

vorher_registry=$(registry_stand)
vorher_docker=$(docker_stand)

tmp_home="$(mktemp -d)"
trap 'rm -rf -- "$tmp_home"' EXIT

docker_config=()
if [ -d "$echte_home/.docker" ]; then
  docker_config=(DOCKER_CONFIG="$echte_home/.docker")
fi

rc=0
env -u XDG_CONFIG_HOME -u XDG_CACHE_HOME -u XDG_DATA_HOME \
  HOME="$tmp_home" BRAIN_KEINE_COMPLETION=1 ${docker_config[@]+"${docker_config[@]}"} \
  ./brain "$@" || rc=$?

# Geschützt sind nur Container, deren Name mit BRAIN_ISOLIERT_GESCHUETZT beginnt (Standard brain-portal). Für sie
# zählt ihr Eintrag (ID, Name, Zustand): verschwunden oder im Zustand geändert ist eine Abweichung. Alle anderen
# Container (Zufallsnamen, Test-Container des Laufs, brain-ui-*, wiki-ui-*) sind keine Abweichung, auch wenn sie
# verschwinden. Ohne lesbaren Docker-Stand zählt jeder Wechsel.
docker_abweichung() {
  local vorher="$1" nachher="$2" zeile _id name _zustand
  case "$vorher" in
    kein-docker|nicht-erreichbar)
      [ "$vorher" = "$nachher" ] && return 1
      return 0 ;;
  esac
  while IFS= read -r zeile; do
    [ -n "$zeile" ] || continue
    read -r _id name _zustand <<<"$zeile"
    case "$name" in
      "$geschuetzt"*) ;;
      *) continue ;;
    esac
    grep -qxF -- "$zeile" <<<"$nachher" || return 0
  done <<<"$vorher"
  return 1
}

nachher_registry=$(registry_stand)
nachher_docker=$(docker_stand)

if [ "$vorher_registry" != "$nachher_registry" ] || docker_abweichung "$vorher_docker" "$nachher_docker"; then
  echo "Abbruch: Isolation verletzt, Registry oder Docker-Container hat sich während des ./brain-Laufs geändert. Inhalte werden nicht ausgegeben; bitte von Hand prüfen." >&2
  exit 4
fi
exit "$rc"
