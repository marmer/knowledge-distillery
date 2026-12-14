#!/usr/bin/env bash
# Endabnahme des Portals (Spec #393, ADR 0009) mit echtem Docker in einem Wegwerf-Aufbau. Von Hand oder durch einen
# Agenten aufzurufen, nicht Teil von ./brain test:   tests/abnahme-portal.sh
#
# Isolation: Registry (BRAIN_REGISTRY), Kopie der Beispiel-Instanz, Portal-Dateien (BRAIN_PORTAL_ORDNER) und Containername
# (BRAIN_PORTAL_CONTAINER) liegen im eigenen mktemp-Ordner bzw. tragen einen eigenen Namen. Die echte Registry
# (~/.config/brain-engine/registry.json), der echte Container brain-portal und .brain/portal im Klon werden weder gelesen
# (außer md5 der Registry) noch geschrieben, gestoppt oder neu erzeugt. Aufgeräumt wird nur, was dieses Skript selbst
# angelegt hat. Alle Ports (Portal, Brain, feste Karte der Beispiel-Instanz über BRAIN_PORTAL_BEISPIELPORT) wählt es selbst frei
# und nie aus 39000 bis 39002; ein laufendes echtes Portal stört deshalb nicht.
#
# Ausgabe: je Schritt OK oder FEHLER; Exit-Code 0 nur, wenn alle Schritte und die Nachprüfung (Registry-md5 und fremde
# Container unverändert) bestanden sind.
set -uo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
engine="$(pwd)"
echte_registry="${HOME}/.config/brain-engine/registry.json"
name=abnahme
fehler=0
eigener_container=""
arbeit=""
portal_log=""
logger_pid=""

meldung() { printf '%s\n' "$*"; }
ok() { meldung "OK      $*"; }
fehlt() { meldung "FEHLER  $*"; fehler=$((fehler + 1)); }
abbruch() { meldung "ABBRUCH $*" >&2; exit 2; }

port_belegt() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

freier_port() { # <ab> <ausser…>
  local p="$1" q v
  shift
  while true; do
    v=0
    for q in "$@"; do [ "$q" = "$p" ] && v=1; done
    if [ "$v" = 0 ] && ! port_belegt "$p"; then echo "$p"; return 0; fi
    p=$((p + 1))
  done
}

md5_registry() { if [ -f "$echte_registry" ]; then md5sum "$echte_registry" | cut -d' ' -f1; else echo "(keine Registry)"; fi; }
container_stand() { docker ps -a --format '{{.ID}} {{.Names}} {{.State}}' | grep -v " ${eigener_container:-@@keiner@@} " | sort; }

# Aufräumen (trap): nur der eigene Container und der eigene mktemp-Ordner; danach die Nachprüfung.
aufraeumen() {
  local code=$?
  trap - EXIT INT TERM
  [ -z "$logger_pid" ] || kill "$logger_pid" 2>/dev/null || true
  if [ -n "$eigener_container" ]; then
    docker rm -f "$eigener_container" >/dev/null 2>&1 || true
    if docker inspect "$eigener_container" >/dev/null 2>&1; then fehlt "Aufräumen: Container $eigener_container ließ sich nicht entfernen"; fi
  fi
  if [ -n "$arbeit" ] && [ -d "$arbeit" ]; then rm -rf -- "$arbeit" || fehlt "Aufräumen: $arbeit ließ sich nicht entfernen"; fi
  if [ -n "${md5_vorher:-}" ]; then
    meldung "--- Nachprüfung"
    local md5_nachher stand_nachher
    md5_nachher="$(md5_registry)"
    if [ "$md5_vorher" = "$md5_nachher" ]; then ok "echte Registry unverändert (md5 $md5_nachher)"; else fehlt "echte Registry verändert: $md5_vorher -> $md5_nachher"; fi
    stand_nachher="$(container_stand)"
    if [ "$stand_vorher" = "$stand_nachher" ]; then
      ok "fremde Container unverändert ($(printf '%s\n' "$stand_nachher" | grep -c .) Stück, ID und Zustand verglichen)"
    else
      fehlt "fremde Container verändert:"
      diff <(printf '%s\n' "$stand_vorher") <(printf '%s\n' "$stand_nachher") >&2 || true
    fi
    if [ -n "$eigener_container" ]; then
      if docker ps -a --format '{{.Names}}' | grep -qx "$eigener_container"; then fehlt "eigener Container $eigener_container noch vorhanden"; else ok "eigener Container $eigener_container und Arbeitsordner entfernt"; fi
    fi
  fi
  if [ "$code" -ne 0 ] || [ "$fehler" -ne 0 ]; then
    meldung "ERGEBNIS: FEHLER ($fehler Fehler)"
    exit 1
  fi
  meldung "ERGEBNIS: OK"
  exit 0
}

command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 || abbruch "Docker ist nicht erreichbar."
command -v curl >/dev/null 2>&1 || abbruch "curl fehlt."

md5_vorher="$(md5_registry)"
stand_vorher="$(container_stand)"
eigener_name="brain-abnahme-$$"
if docker ps -a --format '{{.Names}}' | grep -qx "$eigener_name"; then abbruch "Container $eigener_name existiert schon."; fi

trap aufraeumen EXIT
trap 'exit 130' INT TERM

arbeit="$(mktemp -d)" || abbruch "mktemp fehlgeschlagen."
meldung "--- Aufbau in $arbeit"
cp -R "$engine/beispiele/leitstand-sued" "$arbeit/brain" || abbruch "Beispiel-Instanz nicht kopierbar."
brain_port="$(freier_port 39100 39000 39001 39002)"
beispiel_port="$(freier_port $((brain_port + 1)) 39000 39001 39002 "$brain_port")"
portal_port="$(freier_port $((beispiel_port + 1)) 39000 39001 39002 "$brain_port" "$beispiel_port")"
printf '{"brains":[{"name":"%s","wurzel":"%s","port":%s}],"version":1}\n' "$name" "$arbeit/brain" "$brain_port" >"$arbeit/registry.json"
meldung "Registry $arbeit/registry.json, Brain $name auf Port $brain_port, Beispiel-Instanz auf Port $beispiel_port, Portal auf Port $portal_port, Container $eigener_name"

export BRAIN_REGISTRY="$arbeit/registry.json"
export BRAIN_PORTAL_ORDNER="$arbeit/portal"
export BRAIN_PORTAL_CONTAINER="$eigener_name"
export BRAIN_PORTAL_BEISPIELPORT="$beispiel_port"
launcher="$engine/startBrainUI.sh"

# 1. Portal starten (ohne Argument: das Skript liest am Ende nur das Log mit; das Mitlesen wird nach der Meldung beendet)
portal_log="$arbeit/portal-start.log"
eigener_container="$eigener_name"
BRAIN_PORTAL_WUNSCH="$portal_port" "$launcher" >"$portal_log" 2>&1 &
logger_pid=$!
for ((i = 0; i < 300; i++)); do
  grep -q 'Strg+C beendet nur das Mitlesen' "$portal_log" 2>/dev/null && break
  kill -0 "$logger_pid" 2>/dev/null || break
  sleep 1
done
kill "$logger_pid" 2>/dev/null || true
wait "$logger_pid" 2>/dev/null || true
logger_pid=""
if grep -q "Portal: http://localhost:${portal_port}/" "$portal_log"; then
  ok "Portal gestartet: http://localhost:${portal_port}/ (Container $eigener_name)"
else
  fehlt "Portal nicht gestartet:"
  sed 's/^/        /' "$portal_log" >&2
  exit 1
fi
portal="http://localhost:${portal_port}"

# 2. Seite mit Token
token=""
for ((i = 0; i < 60 && ${#token} == 0; i++)); do
  seite="$(curl --silent --max-time 5 --write-out '\n%{http_code}' "$portal/" || true)"
  kodex="${seite##*$'\n'}"
  token="$(printf '%s' "$seite" | sed -n 's/.*name="brain-token" content="\([^"]*\)".*/\1/p' | head -n 1)"
  [ -n "$token" ] || sleep 1
done
if [ "$kodex" = 200 ] && [ -n "$token" ]; then ok "Seite des Portals liefert 200 mit Token"; else fehlt "Seite des Portals: HTTP ${kodex:-?}, Token ${token:+vorhanden}${token:-fehlt}"; exit 1; fi

zustand() { curl --silent --max-time 5 "$portal/api/zustand" | grep -o "\"name\":\"$name\",\"zustand\":\"[a-z]*\"" | sed 's/.*"zustand":"\([a-z]*\)"/\1/'; }
warte_auf() { # <zustand> <sekunden>
  local i z=""
  for ((i = 0; i < $2; i++)); do
    z="$(zustand || true)"
    [ "$z" = "$1" ] && return 0
    sleep 1
  done
  return 1
}

# 3. Zustand gestoppt
z="$(zustand || true)"
if [ "$z" = gestoppt ]; then ok "/api/zustand: $name gestoppt"; else fehlt "/api/zustand: $name ist '${z:-nicht aufgeführt}', erwartet gestoppt"; fi

# 4. Brain starten (start <name> erkennt das laufende Portal am unveränderten Plan und startet über dessen API)
if start_aus="$(env -u BRAIN_PORTAL_WUNSCH "$launcher" start "$name" 2>&1)"; then
  ok "start $name: ${start_aus##*$'\n'}"
else
  fehlt "start $name abgelehnt: $start_aus"
fi
if warte_auf laeuft 120; then ok "Zustand von $name wird laeuft"; else fehlt "Zustand von $name wurde nicht laeuft (zuletzt '$(zustand || true)')"; fi

# 5. Brain-Port liefert HTML
antwort="$arbeit/brain-antwort.html"
kodex="$(curl --silent --max-time 20 --output "$antwort" --write-out '%{http_code}' "http://localhost:${brain_port}/" -H 'Accept: text/html' -H 'Sec-Fetch-Dest: document' || true)"
if [ "$kodex" = 200 ] && grep -qi '<html' "$antwort"; then ok "Brain-Port $brain_port liefert 200 mit HTML"; else fehlt "Brain-Port $brain_port: HTTP ${kodex:-?}, HTML ${kodex:+geprüft}"; fi

# 6. falscher Host-Header wird abgelehnt (DNS-Rebinding-Schutz)
for ziel in "$portal" "http://localhost:${brain_port}"; do
  kodex="$(curl --silent --max-time 10 --output /dev/null --write-out '%{http_code}' -H 'Host: boese.example' "$ziel/" || true)"
  case "$kodex" in
    4??) ok "falscher Host-Header an $ziel abgelehnt (HTTP $kodex)" ;;
    *) fehlt "falscher Host-Header an $ziel nicht abgelehnt (HTTP ${kodex:-?})" ;;
  esac
done

# 7. stop <name>
if stop_aus="$(env -u BRAIN_PORTAL_WUNSCH "$launcher" stop "$name" 2>&1)"; then ok "stop $name: ${stop_aus##*$'\n'}"; else fehlt "stop $name abgelehnt: $stop_aus"; fi
if warte_auf gestoppt 60; then ok "Zustand von $name wird gestoppt"; else fehlt "Zustand von $name wurde nicht gestoppt (zuletzt '$(zustand || true)')"; fi

