# syntax=docker/dockerfile:1
# Werkzeug-Container für ./brain (ADR 0005). Stufen (Ticket #67):
#   basis                     Node-Basis, Systemwerkzeuge, ruff; ohne npm-Pakete
#   abhaengigkeiten           npm ci mit allen Paketen, auch typescript (Zwischenstufe, nie ausgeliefert)
#   test                      mit TypeScript (tsc) für ./brain test und ./brain typecheck
#   laufzeit-abhaengigkeiten  wie abhaengigkeiten, ohne typescript (Zwischenstufe, nie ausgeliefert)
#   werkzeug                  Laufzeit-Image von ./brain: letzte Stufe, ohne TypeScript (ci.yml, image-scan, publish)
# procps (ps) braucht Stryker, um Prozessbäume zu beenden (Mutation Testing, ADR 0011); ohne ps erkennt es Timeouts nicht.
# Der TypeScript-Compiler (native tsc, Go-Laufzeit) gehört nicht ins ausgelieferte Image; ./brain wählt die
# Stufe je Befehl (test und typecheck: test, sonst werkzeug). Der Quellcode wird nicht kopiert, sondern beim
# Aufruf eingehängt (siehe ./brain).
FROM node:26.15.0-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS basis

# passwd/login.defs gezielt auf den Fix-Stand heben (CVE-2026-150246). Der Befehl muss sich ändern, damit
# die Schicht neu gebaut wird; eine gecachte Schicht hielte den alten Stand fest.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --only-upgrade --no-install-recommends passwd login.defs \
    && apt-get install -y --no-install-recommends git ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*

# ruff (Lint und Format der Python-Tests, ./brain stil): exakt gepinnt, in eigener Schicht
# vor dem npm-Teil, damit Änderungen an package.json sie nicht neu bauen lassen.
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/ruff \
    && /opt/ruff/bin/pip install --no-cache-dir --disable-pip-version-check ruff==0.17.6 \
    && ln -s /opt/ruff/bin/ruff /usr/local/bin/ruff

# MOBI/AZW3 → EPUB (Adapter kindle.ts, ADR 0012): Python-Paket `mobi` (KindleUnpack, GPL-3, ohne DRM-Entfernung)
# in eigener venv, alle Pakete exakt gepinnt; eigene Schicht, damit sie unabhängig vom npm-Teil bleibt.
RUN python3 -m venv /opt/mobi \
    && /opt/mobi/bin/pip install --no-cache-dir --disable-pip-version-check \
        mobi==0.4.1 loguru==0.8.0 standard-imghdr==3.13.0

WORKDIR /werkzeug
COPY package.json package-lock.json ./

FROM basis AS abhaengigkeiten
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM abhaengigkeiten AS laufzeit-abhaengigkeiten
# Ohne typescript: die Laufzeit (Werkzeug-Befehle) braucht keinen Compiler. Der Lauf bricht ab, falls
# ein Rest von typescript bleibt (npm lässt den leeren Scope-Ordner @typescript zurück).
RUN npm uninstall --no-save typescript \
    && rm -rf node_modules/@typescript \
    && test ! -e node_modules/typescript \
    && test ! -e node_modules/.bin/tsc \
    && test ! -e node_modules/@typescript

# Node sucht Pakete in allen Elternordnern; /node_modules erreicht damit den
# eingehängten Quellcode unter jedem Pfad. HOME gilt für jede Benutzerkennung,
# $HOME/.npm wird beim Aufruf zum npm-Cache-Volume.
FROM basis AS test
COPY --from=abhaengigkeiten /werkzeug/node_modules /werkzeug/node_modules
RUN ln -s /werkzeug/node_modules /node_modules \
    && mkdir -p /home/wiki/.npm && chmod -R 1777 /home/wiki
ENV HOME=/home/wiki \
    BRAIN_IM_CONTAINER=1

FROM basis AS werkzeug
COPY --from=laufzeit-abhaengigkeiten /werkzeug/node_modules /werkzeug/node_modules
RUN ln -s /werkzeug/node_modules /node_modules \
    && mkdir -p /home/wiki/.npm && chmod -R 1777 /home/wiki
ENV HOME=/home/wiki \
    BRAIN_IM_CONTAINER=1
