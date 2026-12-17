#!/usr/bin/env bash
# Wählt den Weg, über den ein Job Docker-Hub-Images zieht (Ticket #95, Spec #20, ADR 0010).
#
# Probiert in dieser Reihenfolge und nimmt den ersten Weg, über den ein digest-gepinntes Probe-Image zieht:
#   1. runner: die Anmeldung, die der Runner mitbringt (ohne Abmeldung);
#   2. mirror: der Spiegel mirror.gcr.io (anonym, ohne Abmeldung);
#   3. logout: docker logout, danach anonym gegen Docker Hub.
# Jeder Ersatzweg (2, 3) gibt eine Warnung mit dem Grund aus.
#
# Eingaben (Umgebung):
#   ERZWUNGEN  automatisch (Standard, auch leer), mirror oder logout. Ein erzwungener Weg überspringt die
#              vorigen Wege; er wird trotzdem geprüft, und ein Fehlschlag bricht ab.
#   DOCKER     Docker-Befehl (Standard: docker; die Tests setzen einen Ersatz).
#   GITHUB_OUTPUT  Ausgabedatei des Laufs (ohne Angabe: stdout).
# Ausgaben: weg (runner|mirror|logout), buildkit_opts (leer außer bei mirror), qemu_image.
set -euo pipefail

DOCKER="${DOCKER:-docker}"
# alpine:3.23, Index-Digest (Docker Hub und Spiegel liefern denselben Digest).
HUB_PROBE="docker.io/library/alpine@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2"
SPIEGEL_PROBE="mirror.gcr.io/library/alpine@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2"
# moby/buildkit:buildx-stable-1, Digest zum Zeitpunkt des Pins; bei einem Wechsel hier und in ADR 0010 nachziehen.
SPIEGEL_BUILDKIT="mirror.gcr.io/moby/buildkit@sha256:806a47f64ca083ba5729962932a9a5221cce2caf09948e20e671161835091f0c"
# tonistiigi/binfmt:latest, Digest zum Zeitpunkt des Pins.
SPIEGEL_QEMU="mirror.gcr.io/tonistiigi/binfmt@sha256:400a4873b838d1b89194d982c45e5fb3cda4593fbfd7e08a02e76b03b21166f0"
STANDARD_QEMU="docker.io/tonistiigi/binfmt:latest"

PROBE_GRUND=""

probe() {
  # Zieht das Probe-Image; bei Fehlschlag steht der letzte Fehlerzeile in PROBE_GRUND (ohne Workflow-Befehle).
  local ausgabe
  if ausgabe=$("$DOCKER" pull --quiet "$1" 2>&1); then
    return 0
  fi
  PROBE_GRUND=$(printf '%s\n' "$ausgabe" | grep -v '^[[:space:]]*$' | tail -n 1 | tr -d '\r' | cut -c1-240 | sed 's/::/ /g') || true
  PROBE_GRUND=${PROBE_GRUND:-unbekannter Fehler}
  return 1
}

abmelden() {
  "$DOCKER" logout >/dev/null 2>&1 || true
}

setze_ausgabe() {
  printf '%s=%s\n' "$1" "$2" >> "${GITHUB_OUTPUT:-/dev/stdout}"
}

warnung() {
  echo "::warning::$1"
}

fehler() {
  echo "::error::$1" >&2
}

erzwungen="${ERZWUNGEN:-automatisch}"
case "$erzwungen" in
  automatisch) erzwungen="" ;;
  mirror | logout) ;;
  *)
    fehler "Unbekannter Schalter ERZWUNGEN=$erzwungen (erlaubt: automatisch, mirror, logout)."
    exit 1
    ;;
esac

if [ -n "$erzwungen" ]; then
  if [ "$erzwungen" = logout ]; then
    abmelden
  fi
  if [ "$erzwungen" = mirror ]; then
    ziel=$SPIEGEL_PROBE
  else
    ziel=$HUB_PROBE
  fi
  if ! probe "$ziel"; then
    fehler "Erzwungener Weg $erzwungen zieht das Probe-Image nicht: $PROBE_GRUND"
    exit 1
  fi
  weg=$erzwungen
  warnung "Ausweichweg $weg per Schalter erzwungen (Probe ok); Weg-Auswahl übersprungen."
elif probe "$HUB_PROBE"; then
  weg=runner
else
  hub_grund=$PROBE_GRUND
  if probe "$SPIEGEL_PROBE"; then
    weg=mirror
    warnung "Docker Hub lehnt die Anmeldung des Runners ab ($hub_grund); Ausweichweg: Spiegel mirror.gcr.io."
  else
    spiegel_grund=$PROBE_GRUND
    abmelden
    if probe "$HUB_PROBE"; then
      weg=logout
      warnung "Docker Hub lehnt die Anmeldung des Runners ab ($hub_grund), der Spiegel zieht nicht ($spiegel_grund); Ausweichweg: docker logout, anonymer Zug."
    else
      fehler "Kein Weg zieht das Probe-Image. Runner: $hub_grund. Spiegel: $spiegel_grund. Anonym: $PROBE_GRUND."
      exit 1
    fi
  fi
fi

echo "::notice::Docker-Hub-Weg: $weg"
setze_ausgabe weg "$weg"
if [ "$weg" = mirror ]; then
  setze_ausgabe buildkit_opts "image=$SPIEGEL_BUILDKIT"
  setze_ausgabe qemu_image "$SPIEGEL_QEMU"
else
  setze_ausgabe buildkit_opts ""
  setze_ausgabe qemu_image "$STANDARD_QEMU"
fi
