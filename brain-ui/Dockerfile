FROM node:26.14.0-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389

# Werkzeuge für Klon und Plugin-Installation
# passwd/login.defs gezielt auf den Fix-Stand heben (CVE-2026-150246). Der Befehl muss sich ändern, damit
# die Schicht neu gebaut wird; eine gecachte Schicht hielte den alten Stand fest.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --only-upgrade --no-install-recommends passwd login.defs \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ARG QUARTZ_VERSION=v5.4.2

WORKDIR /usr/src/app
RUN git clone --depth 1 --branch "${QUARTZ_VERSION}" https://github.com/jackyzha0/quartz.git . \
    && rm -rf .git content \
    && mkdir content \
    && npm ci \
    && npx quartz plugin install \
    && npm uninstall --no-save typescript
# Der TypeScript-Compiler (native tsc, gebaut mit Go-Laufzeit) wird zur Laufzeit nicht gebraucht: Quartz
# baut über tsx und esbuild, quartz/ importiert typescript nicht. Ohne ihn entfällt der Go-Fund im Image
# (CVE-2026-97044 ff.), bis Quartz selbst eine gefixte Version liefert.

# Lesbare Eigenschaften: note-properties zeigt Objekte im Frontmatter (generated,
# Einträge von verified) als JSON. Der Patch ersetzt das durch "by · at" mit der
# Zeit in UTC auf Minuten gekürzt. Das Plugin bündelt die Anzeige zweimal (Haupt- und
# Komponenten-Bundle); findet der Patch die Stelle nicht je genau einmal, bricht der Build ab.
RUN node <<'PATCH'
const fs = require("fs");
const ordner = "node_modules/@quartz-community/note-properties/dist/";
const alt = /\/\* @__PURE__ \*\/ jsx\("code", \{ children: JSON\.stringify\((\w+)\) \}\)/g;
const anker = "function renderScalar(";
const hilfe = `function lesbarerWert(wert) {
  const teile = wert instanceof Date ? [wert] : Object.values(wert);
  return teile.map((teil) => {
    if (teil instanceof Date) teil = teil.toISOString();
    if (teil !== null && typeof teil === "object") return JSON.stringify(teil);
    const text = String(teil);
    const istZeit = /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}/.test(text) && !Number.isNaN(Date.parse(text));
    return istZeit ? new Date(text).toISOString().slice(0, 16).replace("T", " ") + " UTC" : text;
  }).join(" \\u00b7 ");
}
`;
for (const datei of ["index.js", "components/index.js"]) {
  const quelle = fs.readFileSync(ordner + datei, "utf8");
  if ((quelle.match(alt) || []).length !== 1 || quelle.split(anker).length !== 2) {
    throw new Error(`note-properties: Patch-Stelle in ${datei} nicht eindeutig gefunden`);
  }
  const neu = quelle.replace(alt, "lesbarerWert($1)").replace(anker, hilfe + anker);
  fs.writeFileSync(ordner + datei, neu);
}
PATCH

EXPOSE 8080 3001
CMD ["npx", "quartz", "build", "--serve", "--watch", "--port", "8080", "--wsPort", "3001"]
