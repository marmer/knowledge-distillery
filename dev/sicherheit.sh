#!/usr/bin/env bash
# Lokaler Sicherheitsscan (ADR 0010, Nachtrag Ticket #32): die eine Naht für Trivy (Dateisystem und Konfiguration)
# und gitleaks (Git-Historie). ./brain sicherheit ruft sie auf dem Rechner auf; die CI-Jobs dateisystem
# (Aktion trivy-scan, Befehl fs) und gitleaks (security.yml, Befehl geheimnisse) rufen dieselbe Stelle auf.
# Keine Zugangsdaten, kein Docker-Socket. Trivy läuft als gepinnter Container (braucht Docker), gitleaks als
# gepinntes Binary mit geprüfter Prüfsumme. Die Versionen stehen nur in sicherheit-pins.env.
#
# Aufruf: sicherheit.sh fs [--sarif <datei>] | geheimnisse
# Exit: 0 ohne Befund, 1 Fund, 2 Aufruf- oder Infrastrukturfehler, 3 Docker nicht erreichbar.
set -euo pipefail

wurzel="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
. "$wurzel/dev/sicherheit-pins.env"
docker="${BRAIN_DOCKER:-docker}"
cache="${BRAIN_SICHERHEIT_CACHE:-$wurzel/.brain/sicherheit}"

aufruf() {
  echo "Aufruf: ./brain sicherheit fs [--sarif <datei>] | geheimnisse" >&2
  exit 2
}

# Trivy läuft mit denselben Einstellungen wie in der CI: Dateisystem und Konfiguration, Gate über TRIVY_GATE
# (HIGH/CRITICAL mit Fix; Ausnahmen nur aus .trivyignore.yaml). Ohne Docker-Socket.
# Die Ordner .brain und .brain-work sind lokale Arbeitsordner (Zwischenstände, Kopien von Klonen), die CI hat sie nicht.
ausgabe=()
trivy_lauf() {
  "$docker" run --rm \
    -v "$wurzel:/src:ro" \
    -v "$cache/trivy-cache:/root/.cache" \
    ${ausgabe[@]+"${ausgabe[@]}"} \
    -e TRIVY_NO_PROGRESS=true \
    "$TRIVY_IMAGE" fs --scanners vuln,misconfig /src/. "${TRIVY_GATE[@]}" \
    --skip-dirs .brain --skip-dirs .brain-work "$@"
}

scan_fs() {
  local sarif=""
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --sarif)
        [ -n "${2:-}" ] || aufruf
        sarif="$2"
        shift 2 ;;
      *) aufruf ;;
    esac
  done
  # Ausnahmeliste zuerst (Begründung und Ablaufdatum), wie in der CI; ein Verstoß bricht mit dem Befund ab.
  python3 "$wurzel/tests/trivyignore-pruefen.py"
  if ! command -v "$docker" >/dev/null 2>&1 || ! "$docker" version --format '{{.Server.Version}}' >/dev/null 2>&1; then
    echo "Nicht ausgeführt (nicht geprüft): Docker ist nicht erreichbar; Trivy läuft als Container." >&2
    exit 3
  fi
  mkdir -p "$cache/trivy-cache"
  local rc=0
  if [ -n "$sarif" ]; then
    mkdir -p "$(dirname "$sarif")"
    local sarif_ordner sarif_name
    sarif_ordner="$(cd "$(dirname "$sarif")" && pwd)"
    sarif_name="$(basename "$sarif")"
    rm -f "$sarif"
    ausgabe=(-v "$sarif_ordner:/ausgabe")
    # Erst der SARIF-Bericht (für den Security-Tab), dann das Gate. Scheitert der Bericht, gibt es keine
    # Aussage zu Funden: Infrastrukturfehler, kein SARIF.
    if ! trivy_lauf --format sarif --output "/ausgabe/$sarif_name" --exit-code 0; then
      echo "Fehler: Trivy-Scan (Dateisystem) konnte nicht laufen (Infrastrukturfehler, keine Aussage zu Funden); kein SARIF." >&2
      exit 2
    fi
    [ -s "$sarif" ] || { echo "Fehler: Trivy-Scan (Dateisystem) lieferte keine SARIF-Datei." >&2; exit 2; }
  fi
  trivy_lauf --format table --exit-code 1 || rc=$?
  case "$rc" in
    0) ;;
    1) echo "Fund: Trivy-Gate (Dateisystem): HIGH/CRITICAL-Funde mit verfügbarem Fix (Details oben)." >&2; exit 1 ;;
    *) echo "Fehler: Trivy-Gate (Dateisystem) konnte nicht laufen (Exit $rc, Infrastrukturfehler)." >&2; exit 2 ;;
  esac
}

# gitleaks als Binary: nur geladen, wenn die Prüfsumme des Tarballs zum Pin passt; danach im Cache.
gitleaks_laden() {
  local ordner="$1"
  local datei="gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
  local url="${BRAIN_SICHERHEIT_GITLEAKS_URL:-https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/$datei}"
  local tmp
  tmp="$(mktemp -d)"
  mkdir -p "$ordner"
  curl -sSfL -o "$tmp/$datei" "$url"
  if ! echo "$GITLEAKS_SHA256  $tmp/$datei" | sha256sum -c - >&2; then
    rm -rf -- "$tmp"
    echo "Fehler: Prüfsumme von gitleaks $GITLEAKS_VERSION stimmt nicht; das Binary wird nicht benutzt." >&2
    exit 2
  fi
  tar -xzf "$tmp/$datei" -C "$ordner" gitleaks
  chmod +x "$ordner/gitleaks"
  rm -rf -- "$tmp"
}

scan_geheimnisse() {
  [ "$#" -eq 0 ] || aufruf
  local ordner="$cache/gitleaks-$GITLEAKS_VERSION"
  if [ ! -x "$ordner/gitleaks" ]; then
    gitleaks_laden "$ordner"
  fi
  # Wie in der CI: gitleaks git über die Historie, Befunde geschwärzt; .gitleaksignore gilt automatisch.
  # Der Umfang in der CI (CI=true, GitHub setzt es) bleibt wie bisher: alle Refs (gitleaks-Standard, kein --log-opts).
  # Lokal sind es nur Remote-Zweige, Tags und HEAD: lokale, nicht gepushte Zweige sieht die CI nicht, und ein Fund dort
  # wäre lokal ein anderer Befund als auf dem Server (ADR 0010, Nachtrag Ticket #32).
  local umfang=(--log-opts="--remotes --tags HEAD")
  if [ "${CI:-}" = "true" ]; then
    umfang=()
  fi
  cd "$wurzel"
  exec "$ordner/gitleaks" git --redact --no-banner --verbose ${umfang[@]+"${umfang[@]}"} .
}

case "${1:-}" in
  fs) shift; scan_fs "$@" ;;
  geheimnisse) shift; scan_geheimnisse "$@" ;;
  *) aufruf ;;
esac
