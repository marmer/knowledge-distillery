# syntax=docker/dockerfile:1
# Werkzeug-Container für ./brain (ADR 0005).
# Schichten: Node-Basis → Systemwerkzeuge → ruff → Manifest/Lockfile → npm ci (mit typescript und
# @types/node für ./brain typecheck, @biomejs/biome für ./brain stil; es entsteht keine Ausgabe,
# ein Build-Schritt entfällt).
# Der Quellcode wird nicht kopiert, sondern beim Aufruf eingehängt (siehe ./brain).
FROM node:26.14.0-slim

# passwd/login.defs gezielt auf den Fix-Stand heben (CVE-2026-150246). Der Befehl muss sich ändern, damit
# die Schicht neu gebaut wird; eine gecachte Schicht hielte den alten Stand fest.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --only-upgrade --no-install-recommends passwd login.defs \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# ruff (Lint und Format der Python-Tests, ./brain stil): exakt gepinnt, in eigener Schicht
# vor dem npm-Teil, damit Änderungen an package.json sie nicht neu bauen lassen.
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/ruff \
    && /opt/ruff/bin/pip install --no-cache-dir --disable-pip-version-check ruff==0.17.6 \
    && ln -s /opt/ruff/bin/ruff /usr/local/bin/ruff

# Node sucht Pakete in allen Elternordnern; /node_modules erreicht damit den
# eingehängten Quellcode unter jedem Pfad. HOME gilt für jede Benutzerkennung,
# $HOME/.npm wird beim Aufruf zum npm-Cache-Volume.
WORKDIR /werkzeug
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund \
    && ln -s /werkzeug/node_modules /node_modules \
    && mkdir -p /home/wiki/.npm && chmod -R 1777 /home/wiki

ENV HOME=/home/wiki \
    BRAIN_IM_CONTAINER=1
