#!/usr/bin/env bash
# Startet die Wiki-Oberfläche der Knowledge Distillery lokal per Docker und gibt die URL aus: ohne Argument das Portal
# (ein Container, ADR 0009), mit start <name> das Portal plus den Start dieses Brains über die API des Portals;
# die Ports der Brains stehen in der Registry (./brain port), das Portal berechnet daraus seinen Container-Plan;
# mit stop [name] stoppt man ein Brain oder alle laufenden Brains, ohne das Portal zu beenden.
set -euo pipefail

usage() {
  cat <<'USAGE'
Aufruf: ./startBrainUI.sh [--dauerhaft] [start <name> | stop [name]] [-h]

  (ohne Argument) das Portal starten: ein Container, der die in der Registry vergebenen Brain-Ports einzeln
                veröffentlicht und die Brain-Repos schreibgeschützt einhängt (http://localhost:39000/, überschreibbar mit
                BRAIN_PORTAL_WUNSCH). Ändert sich der Plan (neues Brain, neuer Port), erzeugt der Start den Container neu;
                bei gleichem Plan und laufendem Portal bleibt er unverändert. Ist ein Brain-Port von einem fremden
                Programm belegt, bricht der Start mit Port, Brain und Verursacher ab und weicht nie aus.
                Die Beispiel-Instanz steht als feste Karte (Port 39001) im Portal. Das Portal läuft als losgelöster
                Container und trägt die Brain-Prozesse; Strg+C beendet nur das Mitlesen des Logs, Portal und
                Brains bleiben laufen (Beenden: docker stop brain-portal).
                Der Containername ist mit BRAIN_PORTAL_CONTAINER änderbar (Standard brain-portal; für Wegwerf-Aufbauten wie
                tests/abnahme-portal.sh, die den echten Container nie anfassen). Den festen Port der Beispiel-Instanz
                (39001) lenkt BRAIN_PORTAL_BEISPIELPORT um, ebenfalls nur für solche Aufbauten.
  --dauerhaft   das Portal mit „--restart unless-stopped“ starten: Docker fährt es beim Systemstart selbst wieder hoch
                (ein eigener Systemdienst entfällt), bis man es mit docker stop beendet. Brains mit autostart in der Registry
                starten dann mit. Eine geänderte Neustartregel gilt als geänderter Plan (Container wird neu erzeugt);
                ohne --dauerhaft hat der Container keine Neustartregel.
  stop [name]   ein Brain stoppen, ohne name alle laufenden Brains (das Portal selbst bleibt); geht über die API des
                laufenden Portals, ist es nicht gestartet, meldet der Befehl das und tut nichts.
  start <name>  Abkürzung: das Portal starten wie ohne Argument (gleiche Planprüfung, gleiche Meldung bei belegtem
                Brain-Port, kein Ausweichen), dann das Brain <name> über die API des Portals starten und die URL seines
                Brain-Ports ausgeben. Das Portal läuft losgelöst weiter; das Brain stoppt ./startBrainUI.sh stop <name>.
  portal        wie ohne Argument (Abkürzung aus früheren Versionen)
  -h            diese Hilfe anzeigen

Welche Brains registriert sind, zeigt ./brain liste (./brain anlegen und ./brain einrichten tragen sie ein).
Nur das Portal selbst (Port 39000) weicht bei Belegung auf einen freien Port aus; die Brain-Ports weichen nie aus.
Erzeugt der Start den Container neu und laufen Brains, warnt er vorher: die Neuerzeugung stoppt sie. Nur lokal.
USAGE
}

name=""
portal=0
dauerhaft=0
stoppen=0
if [ "${1:-}" = "--dauerhaft" ]; then
  dauerhaft=1
  shift
  if [ "$#" -gt 1 ] || { [ "$#" = 1 ] && [ "$1" != "portal" ]; }; then usage >&2; exit 2; fi
fi
case "${1:-}" in
  "") portal=1 ;;
  stop)
    if [ "$dauerhaft" = 1 ] || [ "$#" -gt 2 ] || { [ "$#" = 2 ] && [ -z "$2" ]; }; then usage >&2; exit 2; fi
    stoppen=1
    name="${2:-}" ;;
  start)
    if [ "$dauerhaft" = 1 ] || [ "$#" -ne 2 ] || [ -z "$2" ]; then usage >&2; exit 2; fi
    name="$2" ;;
  portal)
    if [ "$#" -ne 1 ]; then usage >&2; exit 2; fi
    portal=1 ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac

cd "$(dirname "${BASH_SOURCE[0]}")"

compose=(docker compose -f brain-ui/compose.yaml) # nur für den Bau des Oberflächen-Images

# Lauscht auf 127.0.0.1:<port> schon jemand? Verbindungsversuch über Bashs /dev/tcp (gibt es nur auf dem Host, nicht im
# Container); ein geschlossener Port weist ihn sofort ab.
port_belegt() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

# Erster freier Port ab <wunsch>+1, der nicht in den übrigen Argumenten steht (nicht belegt, nicht schon vergeben).
freier_port() { # <wunsch> <schon vergebene Ports…>
  local p="$1" q v
  shift
  while true; do
    p=$((p + 1))
    [ "$p" -le 65535 ] || p=20000
    port_belegt "$p" && continue
    v=0
    for q in "$@"; do [ "$q" = "$p" ] && v=1; done
    [ "$v" = 1 ] || { echo "$p"; return 0; }
  done
}

# Ausweichen: belegt der Wunsch-Port <wunsch>, wählt es einen freien (eine Zeile mit der Meldung auf stderr).
weiche_aus() { # <wofür> <wunsch> <schon vergebene Ports…>
  local was="$1" wunsch="$2"
  shift 2
  if port_belegt "$wunsch"; then
    local neu
    neu="$(freier_port "$wunsch" "$@")"
    echo ">>> $was: Port $wunsch ist belegt (anderes Brain oder fremder Prozess); für diesen Lauf weiche ich auf $neu aus. Die Konfiguration bleibt unverändert." >&2
    echo "$neu"
  else
    echo "$wunsch"
  fi
}

# Wer lauscht auf 127.0.0.1:<port>? Name und PID, wenn ss sie nennt (eigene Prozesse), sonst ein allgemeiner Hinweis.
wer_belegt() {
  local zeile
  zeile="$(ss -ltnpH "sport = :$1" 2>/dev/null | head -n 1 | sed -n 's/.*users:(("\([^"]*\)",pid=\([0-9]*\).*/\1 (PID \2)/p')"
  echo "${zeile:-ein fremdes Programm (Prozess nicht ermittelbar)}"
}

# Portal als ein Container (ADR 0009): veröffentlicht die in der Registry vergebenen Brain-Ports einzeln und hängt
# die Brain-Repos schreibgeschützt ein. Den Plan berechnet ./brain portal --env (eine Stelle); hier wird er nur
# ausgeführt: gleicher Plan und läuft = nichts tun, geänderter Plan = Container neu erzeugen, belegter Brain-Port =
# Abbruch (nie Ausweichen; nur das Portal selbst weicht aus).
starte_portal() {
  local plan
  plan="$(./brain portal --env)" || exit $?
  set -a
  eval "$plan"
  set +a
  local brain_port=""
  if [ -n "$name" ]; then
    local e
    for e in "${BRAIN_PORTAL_BELEGUNG[@]}"; do [ "${e#*=}" = "$name" ] && brain_port="${e%%=*}"; done
    if [ -z "$brain_port" ]; then
      echo "Fehler: Brain $name ist nicht startbar: unbekannt, außerhalb des Versionsfensters oder ohne Brain-Port (./brain liste)." >&2
      exit 1
    fi
  fi
  if ! docker info >/dev/null 2>&1; then
    echo "Fehler: Docker ist nicht erreichbar. Bitte Docker starten und erneut versuchen." >&2
    exit 1
  fi

  # Die Neustartregel gehört zum Plan: ein Wechsel von/zu --dauerhaft erzeugt den Container neu.
  local plan_kennung="$BRAIN_PORTAL_PLAN" neustart=() beseitigen=(--rm)
  if [ "$dauerhaft" = 1 ]; then
    plan_kennung="${BRAIN_PORTAL_PLAN}-dauerhaft"
    neustart=(--restart unless-stopped)
    beseitigen=() # --rm und --restart schließen sich in Docker aus
  fi
  local stand alt_plan="" alt_port="" laeuft=""
  if stand="$(docker inspect --format '{{index .Config.Labels "brain.plan"}}|{{index .Config.Labels "brain.portal-port"}}|{{.State.Running}}' "$portal_container" 2>/dev/null)"; then
    IFS='|' read -r alt_plan alt_port laeuft <<<"$stand"
    if [ "$alt_plan" = "$plan_kennung" ] && [ "$laeuft" = "true" ] && { [ -z "${BRAIN_PORTAL_WUNSCH:-}" ] || [ "$BRAIN_PORTAL_WUNSCH" = "$alt_port" ]; }; then
      echo ">>> Portal läuft bereits mit unverändertem Plan: http://localhost:${alt_port}/"
      if [ -z "$name" ]; then exit 0; fi
      starte_brain "$alt_port" "$brain_port"
      exit 0
    fi
    echo ">>> Plan oder Port des Portals hat sich geändert; ich erzeuge den Container neu." >&2
    [ "$laeuft" != "true" ] || warne_vor_neuerzeugung "$alt_port"
    docker rm -f "$portal_container" >/dev/null
  fi

  # Brain-Ports gehören den Brains und ändern sich nie von selbst: Ist einer belegt, bricht der Start ab.
  local fehler=0 eintrag p n
  for eintrag in "${BRAIN_PORTAL_BELEGUNG[@]}"; do
    p="${eintrag%%=*}"
    n="${eintrag#*=}"
    if port_belegt "$p"; then
      echo "Fehler: Port $p (Brain $n) ist belegt von $(wer_belegt "$p"). Das Portal weicht nie aus: Programm beenden oder dem Brain mit ./brain port $n <port> einen anderen Port zuweisen." >&2
      fehler=1
    fi
  done
  [ "$fehler" = 0 ] || exit 1

  local belegt=()
  for eintrag in "${BRAIN_PORTAL_BELEGUNG[@]}"; do belegt+=("${eintrag%%=*}"); done
  BRAIN_PORTAL_PORT="$(weiche_aus "Portal" "${BRAIN_PORTAL_WUNSCH:-$BRAIN_PORTAL_PORT}" "${belegt[@]}")"
  # Das Portal ist Node-Dienst im Oberflächen-Image (Quartz und Node sind dort); fehlt das Image, wird es gebaut.
  docker image inspect brain-ui:local >/dev/null 2>&1 || "${compose[@]}" build
  # Der Container läuft losgelöst (-d): Er trägt Portal und Brains (deren Prozesse sind seine Kinder). Strg+C beendet
  # nur das Mitlesen des Logs, nicht das Portal und nicht die Brains (ADR 0009, Abweichung siehe dort).
  docker run -d ${beseitigen[@]+"${beseitigen[@]}"} ${neustart[@]+"${neustart[@]}"} --init --name "$portal_container" \
    --label "brain.plan=$plan_kennung" --label "brain.portal-port=$BRAIN_PORTAL_PORT" \
    --publish "127.0.0.1:${BRAIN_PORTAL_PORT}:${BRAIN_PORTAL_PORT}" \
    "${BRAIN_PORTAL_ARGS[@]}" \
    --env "BRAIN_PORTAL_PORT=$BRAIN_PORTAL_PORT" --env BRAIN_PORTAL_BIND=0.0.0.0 \
    --env "BRAIN_PORTAL_KONFIG=$BRAIN_PORTAL_DIR/dienst.json" \
    brain-ui:local node --no-warnings "$BRAIN_PORTAL_DIENST" >/dev/null
  echo ">>> Portal: http://localhost:${BRAIN_PORTAL_PORT}/"
  [ "$dauerhaft" = 0 ] || echo ">>> Dauerhaft: Docker startet das Portal nach einem Neustart selbst wieder, bis es mit docker stop beendet wird."
  if [ -n "$name" ]; then
    starte_brain "$BRAIN_PORTAL_PORT" "$brain_port"
    echo ">>> Das Portal läuft losgelöst weiter. Beenden: docker stop $portal_container"
    exit 0
  fi
  echo ">>> Strg+C beendet nur das Mitlesen des Logs; Portal und laufende Brains bleiben. Beenden: docker stop $portal_container"
  exec docker logs -f "$portal_container"
}

# Token aus der Seite des laufenden Portals (nur Host localhost wird beantwortet); wartet bis zu <versuche> Sekunden.
portal_token() { # <port> [versuche]
  local t="" i
  for ((i = 0; i < ${2:-1}; i++)); do
    t="$(curl --silent --fail --max-time 5 "http://localhost:$1/" | sed -n 's/.*name="brain-token" content="\([^"]*\)".*/\1/p' | head -n 1)" || true
    [ -z "$t" ] || break
    sleep 1
  done
  echo "$t"
}

# Brain <name> über die geschützte API des Portals starten und die URL seines Brain-Ports nennen.
starte_brain() { # <portal-port> <brain-port>
  local token
  token="$(portal_token "$1" 60)"
  if [ -z "$token" ]; then
    echo "Fehler: Das Portal auf Port $1 antwortet nicht oder liefert kein Token." >&2
    exit 1
  fi
  if ! curl --silent --fail --max-time 10 --request POST --header "portal-token: $token" --output /dev/null "http://localhost:$1/api/brains/$name/start"; then
    echo "Fehler: Das Portal hat den Start von $name abgelehnt." >&2
    exit 1
  fi
  echo ">>> Brain $name startet: http://localhost:$2/"
}

# Die Neuerzeugung des Containers beendet die in ihm laufenden Brain-Prozesse: vorher deutlich warnen.
warne_vor_neuerzeugung() { # <alter portal-port>
  local namen
  namen="$(curl --silent --fail --max-time 3 "http://localhost:$1/api/zustand" 2>/dev/null |
    grep -o '"name":"[^"]*","zustand":"\(laeuft\|startet\)"' | sed 's/"name":"\([^"]*\)".*/\1/' | paste -sd, - | sed 's/,/, /g')" || true
  if [ -n "$namen" ]; then
    echo ">>> WARNUNG: Die Neuerzeugung des Portal-Containers stoppt die laufenden Brains: $namen. Sie müssen danach neu gestartet werden (Autostart-Brains starten mit)." >&2
  else
    echo ">>> WARNUNG: Die Neuerzeugung des Portal-Containers stoppt alle darin laufenden Brains (der Zustand war nicht abfragbar). Sie müssen danach neu gestartet werden." >&2
  fi
}

# stop [name]: ein Brain oder alle über die API des laufenden Portals stoppen. Die Seite des Portals trägt das Token
# (nur Host localhost wird beantwortet); das Portal selbst bleibt laufen. Es läuft nur, wenn der Container läuft.
stoppe_brains() { # [name]
  local stand port laeuft token pfad
  if ! docker info >/dev/null 2>&1; then
    echo "Fehler: Docker ist nicht erreichbar. Bitte Docker starten und erneut versuchen." >&2
    exit 1
  fi
  if ! stand="$(docker inspect --format '{{index .Config.Labels "brain.plan"}}|{{index .Config.Labels "brain.portal-port"}}|{{.State.Running}}' "$portal_container" 2>/dev/null)"; then
    echo ">>> Das Portal läuft nicht ($portal_container); es gibt nichts zu stoppen." >&2
    exit 0
  fi
  IFS='|' read -r _ port laeuft <<<"$stand"
  if [ "$laeuft" != "true" ]; then
    echo ">>> Das Portal läuft nicht ($portal_container); es gibt nichts zu stoppen." >&2
    exit 0
  fi
  token="$(portal_token "$port")"
  if [ -z "$token" ]; then
    echo "Fehler: Das Portal auf Port $port antwortet nicht oder liefert kein Token." >&2
    exit 1
  fi
  if [ -n "${1:-}" ]; then pfad="api/brains/$1/stop"; else pfad="api/stop-alle"; fi
  if curl --silent --fail --max-time 10 --request POST --header "portal-token: $token" --output /dev/null "http://localhost:${port}/$pfad"; then
    if [ -n "${1:-}" ]; then echo ">>> Brain $1 gestoppt."; else echo ">>> Alle Brains gestoppt (das Portal läuft weiter)."; fi
  else
    echo "Fehler: Das Portal hat den Stopp${1:+ von $1} abgelehnt (unbekannter Name?)." >&2
    exit 1
  fi
}

portal_container="${BRAIN_PORTAL_CONTAINER:-brain-portal}"
if ! [[ "$portal_container" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]]; then
  echo "Fehler: BRAIN_PORTAL_CONTAINER ist kein gültiger Docker-Containername." >&2
  exit 2
fi
if [ "$stoppen" = 1 ]; then stoppe_brains "$name"; exit 0; fi
starte_portal
