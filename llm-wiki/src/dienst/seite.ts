// Seiten des Portal-Dienstes (reine Funktionen, serverseitig gerendert, wenig JavaScript, kein Framework, kein Build):
// die Shell nach Variante C des Prototyps. Oben Tabs der geöffneten Brains, links die Seitenleiste mit allen Brains und
// ihrem Oberflächen-Zustand, rechts der Inhalt. Je Brain gibt es die Ansichten Wiki sowie Zustand und Log; Chat und
// Einstellungen sind leere Plätze. Der Server rendert je Brain alle vier Zustände, das Skript schaltet per
// data-zustand um (Zustandsstrom, Server-Sent Events). Das Wiki erscheint im Rahmen (iframe mit sandbox, Origin des Brain-Ports); „im eigenen Tab öffnen“ bleibt als Rückfall.
import type { Oberflaechenzustand, ZustandsEintrag } from "../laufzeit/supervisor.ts";
import { type Akzent, normalisiereHex, textfarbe } from "../akzent.ts";
import { TOKEN_KOPF } from "./zugriffsschutz.ts";

/** Pfad im Brain-Proxy, unter dem der Zustand für das Polling der Warte- und Fehlerseite liegt (siehe proxy.ts). */
export const ZUSTAND_PFAD = "/.brain-portal/zustand";

export const BEISPIEL_NAME = "leitstand-sued";

export type Karte =
  /** Lesbares Brain: Oberfläche unter dem Brain-Port. */
  | { name: string; titel: string; port: number; akzent?: Akzent }
  /** Nicht öffenbares Brain: Hinweis statt Link. */
  | { name: string; hinweis: string };

export type LesbareKarte = Extract<Karte, { port: number }>;

export const maskiert = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/** Style-Attribut mit Akzentfarbe; nur validierte Hex-Werte kommen hinein (Textfarbe wird neu bestimmt), sonst leer. */
const akzentStil = (akzent: Akzent | undefined): string => {
  const farbe = normalisiereHex(akzent?.farbe);
  return farbe ? ` style="--akzent: ${farbe}; --akzent-text: ${textfarbe(farbe)}"` : "";
};

export const ZUSTANDSTEXT: Record<Oberflaechenzustand, string> = {
  gestoppt: "gestoppt",
  startet: "startet …",
  laeuft: "läuft",
  abgestuerzt: "abgestürzt",
};

// Lucide-Icons v1.91.0 (ISC-Lizenz, https://lucide.dev), unverändert aus lucide-static@1.91.0 übernommen und inline als SVG eingebettet (24×24, stroke=currentColor, stroke-width=2).
const ICON = {
  brain:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 18V5"/><path d="M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4"/><path d="M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294"/><path d="M17.996 5.125a4 4 0 0 1 2.526 5.77"/><path d="M18 18a4 4 0 0 0 2-7.465"/><path d="M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517"/><path d="M6 18a4 4 0 0 1-2-7.465"/><path d="M6.004 5.125a4 4 0 0 0-2.526 5.77"/></svg>',
  book: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/></svg>',
  activity:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/></svg>',
  message:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/></svg>',
  settings:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/></svg>',
  square:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/></svg>',
  external:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>',
  play: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/></svg>',
  flask:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2"/><path d="M6.453 15h11.094"/><path d="M8.5 2h7"/></svg>',
  sun: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>',
  moon: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/></svg>',
  monitor:
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>',
} as const;

/** Icon für eine Ansicht im Brain-Bereich. */
const ANSICHT_ICON: Record<string, string> = {
  wiki: ICON.book,
  log: ICON.activity,
  chat: ICON.message,
  einstellungen: ICON.settings,
};

const logtext = (zeilen: string[]) => maskiert(zeilen.length ? zeilen.join("\n") : "(noch keine Ausgabe)");

const zustandsmarke = (zustand: Oberflaechenzustand) =>
  `<span class="zustand"><span class="zustandstext">${ZUSTANDSTEXT[zustand]}</span></span>`;

/** Wartebild: das Brain startet; Log und Abbrechen (stoppt das Brain). Geht bei „läuft“ von selbst weiter. */
export function wartebild(karte: LesbareKarte, zeilen: string[], knoepfe = true): string {
  return `<div class="mitte z-startet">
        <div class="zustand">startet …</div>
        <h2>${maskiert(karte.titel)}</h2>
        <pre class="log" data-log="${maskiert(karte.name)}">${logtext(zeilen)}</pre>
        <p class="leise">Weiter geht es von selbst, sobald das Brain läuft.</p>
        ${knoepfe ? '<button class="zweit" data-aktion="stop">Abbrechen</button>' : ""}
      </div>`;
}

/** Fehlerseite: Ursache und Log eines abgestürzten Brains, Neustart per Knopf. */
export function fehlerseite(
  karte: LesbareKarte,
  ursache: string | undefined,
  zeilen: string[],
  knoepfe = true,
): string {
  return `<div class="mitte z-abgestuerzt">
        <div class="zustand">abgestürzt</div>
        <h2>${maskiert(karte.titel)}</h2>
        <p class="ursache">${maskiert(ursache ?? "Ursache unbekannt.")}</p>
        <pre class="log" data-log="${maskiert(karte.name)}">${logtext(zeilen)}</pre>
        ${knoepfe ? '<button class="primaer" data-aktion="start">Neustart</button>' : ""}
      </div>`;
}

/** Eigenständige Seite des Brain-Proxys (Wartebild oder Fehlerseite auf dem Brain-Port, auch im Rahmen). Sie trägt
 * kein Token: Steuern geht nur im Portal (anderes Origin); die Seite verweist dorthin und fragt den Zustand selbst
 * ab, weil der Live-Reload-Client von Quartz nie neu verbindet. Ein Neuladen erfolgt nur beim Wechsel zu startet,
 * läuft oder abgestürzt, nie bei gestoppt (das Neuladen wäre ein Seitenaufruf und startete das Brain wieder). */
export function proxySeite(
  karte: LesbareKarte,
  zustand: Oberflaechenzustand,
  inhalt: string,
  portalPort: number,
): string {
  return String.raw`<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237c6cf0' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 18V5'/%3E%3Cpath d='M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4'/%3E%3Cpath d='M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294'/%3E%3Cpath d='M17.996 5.125a4 4 0 0 1 2.526 5.77'/%3E%3Cpath d='M18 18a4 4 0 0 0 2-7.465'/%3E%3Cpath d='M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517'/%3E%3Cpath d='M6 18a4 4 0 0 1-2-7.465'/%3E%3Cpath d='M6.004 5.125a4 4 0 0 0-2.526 5.77'/%3E%3C/svg%3E">
  <title>${maskiert(karte.titel)}</title>
  <style>${STIL} .mitte { display: grid; } .brain-seite { min-height: 100vh; background: #fff; }</style>
</head>
<body>
  <div class="brain-seite" data-zustand="${zustand}">
      ${inhalt}
      <p class="leise" id="hinweis" style="text-align:center"></p>
      <p class="leise" style="text-align:center"><a href="http://localhost:${portalPort}/#${encodeURIComponent(karte.name)}" target="_top">Im Portal steuern</a></p>
  </div>
  <script>
const gezeigt = ${JSON.stringify(zustand)};
const name = ${JSON.stringify(karte.name)};
async function pruefe() {
  try {
    const r = await fetch(${JSON.stringify(ZUSTAND_PFAD)}, { cache: "no-store" });
    const d = await r.json();
    document.querySelectorAll("pre.log").forEach((p) => { p.textContent = d.zeilen.join("\n") || "(noch keine Ausgabe)"; p.scrollTop = p.scrollHeight; });
    if (d.zustand === "gestoppt") {
      document.querySelectorAll(".zustand").forEach((z) => { z.textContent = "gestoppt"; });
      document.getElementById("hinweis").textContent = "Das Brain wurde gestoppt. Im Portal wieder starten.";
    } else if (d.zustand !== gezeigt) location.reload();
  } catch {}
}
setInterval(pruefe, 1000);
  </script>
</body>
</html>
`;
}

/** Ansicht „Zustand und Log“ eines Brains. */
function zustandUndLog(karte: LesbareKarte, eintrag: ZustandsEintrag | undefined, zeilen: string[]): string {
  const zustand = eintrag?.zustand ?? "gestoppt";
  return `<div class="inhaltsblock">
        <p>Zustand: ${zustandsmarke(zustand)}</p>
        <p class="ursache" ${zustand === "abgestuerzt" ? "" : "hidden"}>${maskiert(eintrag?.ursache ?? "")}</p>
        <p class="leise">Name <code>${maskiert(karte.name)}</code>, Brain-Port ${karte.port}</p>
        <pre class="log" data-log="${maskiert(karte.name)}">${logtext(zeilen)}</pre>
      </div>`;
}

function einstellungen(name: string, autostart: boolean | undefined): string {
  if (autostart === undefined) return '<p class="leise">Einstellungen: noch ohne Funktion.</p>';
  return `<label class="schalter"><input type="checkbox" class="autostart" data-name="${name}"${autostart ? " checked" : ""}> Mit dem Portal starten</label>
          <p class="leise">Ein Brain mit diesem Schalter startet beim Start des Portals (<code>autostart</code> in der Registry); alle übrigen starten beim Öffnen.</p>`;
}

function brainFlaeche(
  karte: LesbareKarte,
  eintrag: ZustandsEintrag | undefined,
  zeilen: string[],
  autostart: boolean | undefined,
): string {
  const zustand = eintrag?.zustand ?? "gestoppt";
  const name = maskiert(karte.name);
  return `    <section class="brain" data-name="${name}" data-titel="${maskiert(karte.titel)}" data-zustand="${zustand}" data-ansicht="wiki"${akzentStil(karte.akzent)} hidden>
      <nav class="ansichten">
        <button data-ansicht="wiki">${ANSICHT_ICON.wiki}<span>Wiki</span></button>
        <button data-ansicht="log">${ANSICHT_ICON.log}<span>Zustand und Log</span></button>
        <button data-ansicht="chat">${ANSICHT_ICON.chat}<span>Chat</span></button>
        <button data-ansicht="einstellungen">${ANSICHT_ICON.einstellungen}<span>Einstellungen</span></button>
      </nav>
      <div class="ansicht a-wiki">
      <div class="wikileiste">
        <span class="zustand"><span class="zustandstext">${ZUSTANDSTEXT[zustand]}</span></span>
        <a class="zweit eigener-tab" href="http://localhost:${karte.port}/" target="_blank" rel="noopener">${ICON.external}<span>im eigenen Tab öffnen</span></a>
        <button class="zweit nur-aus" data-aktion="start">${ICON.play}<span>Starten</span></button>
        <button class="zweit nur-an" data-aktion="stop">${ICON.square}<span>Stoppen</span></button>
      </div>
      <iframe class="wiki" title="${maskiert(karte.titel)}" data-port="${karte.port}" src="about:blank" sandbox="allow-scripts allow-same-origin allow-popups"></iframe>
      </div>
      <div class="ansicht a-log">${zustandUndLog(karte, eintrag, zeilen)}</div>
      <div class="ansicht a-chat"><div class="mitte"><p class="leise">Chat: noch ohne Funktion.</p></div></div>
      <div class="ansicht a-einstellungen"><div class="mitte">${einstellungen(name, autostart)}</div></div>
    </section>`;
}

function seitenleiste(karte: Karte, eintrag: ZustandsEintrag | undefined): string {
  const name = maskiert(karte.name);
  if ("hinweis" in karte) {
    return `      <li class="eintrag abgelehnt" data-hinweis="${name}"><span class="icon-wrap">${ICON.flask}</span><span class="titel"><strong>${name}</strong><small>Nicht geöffnet: ${maskiert(karte.hinweis)}</small></span></li>`;
  }
  const zustand = eintrag?.zustand ?? "gestoppt";
  const beispiel = karte.name === BEISPIEL_NAME ? ` <small class="leise">Beispiel</small>` : "";
  return `      <li class="eintrag" data-name="${name}" data-zustand="${zustand}" tabindex="0" title="${ZUSTANDSTEXT[zustand]}"${akzentStil(karte.akzent)}>
        <span class="icon-wrap">${ICON.brain}</span><span class="titel">${maskiert(karte.titel)}${beispiel}</span>
      </li>`;
}

const STIL = `
  :root, body[data-theme="dark"] {
    --bg: #0f1117;
    --bg-soft: #171a23;
    --bg-card: #1e2230;
    --bg-hover: #262b3d;
    --border: #2e3348;
    --text: #e4e7f0;
    --text-dim: #9aa1b5;
    --akzent-default: #7c6cf0;
    --erfolg: #2ecc71;
    --warnung: #f0b429;
    --fehler: #e74c3c;
    --log-bg: #0a0c10;
    --log-text: #a8d8a8;
    --shadow: 0 2px 12px rgba(0,0,0,.35);
    --iframe-bg: #1a1a2e;
    --radius: 10px;
    --font-body: "Inter", system-ui, -apple-system, sans-serif;
    --font-mono: "JetBrains Mono", ui-monospace, "SF Mono", monospace;
  }
  body[data-theme="light"] {
    --bg: #f4f5fa;
    --bg-soft: #ffffff;
    --bg-card: #ffffff;
    --bg-hover: #e8eaf3;
    --border: #dde0ea;
    --text: #1d2330;
    --text-dim: #6b7385;
    --akzent-default: #6a5ae0;
    --erfolg: #1e9e55;
    --warnung: #c87f00;
    --fehler: #c0392b;
    --log-bg: #11151c;
    --log-text: #cfe3ff;
    --shadow: 0 2px 8px rgba(0,0,0,.08);
    --iframe-bg: #ffffff;
    --radius: 10px;
    --font-body: "Inter", system-ui, -apple-system, sans-serif;
    --font-mono: "JetBrains Mono", ui-monospace, "SF Mono", monospace;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: var(--font-body, "Inter", system-ui, -apple-system, sans-serif); color: var(--text); background: var(--bg); line-height: 1.5; transition: background .2s, color .2s; }
  button, .primaer { font: inherit; cursor: pointer; }
  code { font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace); font-size: .88em; background: var(--bg-hover); padding: .1em .35em; border-radius: 4px; }
  [hidden] { display: none !important; }
  .icon { width: 1.1em; height: 1.1em; flex: none; vertical-align: -0.15em; }
  .icon-wrap { display: inline-flex; align-items: center; justify-content: center; flex: none; }
  .zustand { display: inline-flex; align-items: center; gap: .4rem; font-size: .82rem; font-weight: 600; }
  [data-zustand="startet"] .zustand { color: var(--warnung); animation: puls 1s infinite; }
  [data-zustand="abgestuerzt"] .zustand { color: var(--fehler); }
  @keyframes puls { 50% { opacity: .3; } }
  .shell { display: grid; grid-template-rows: auto 1fr; height: 100vh; }
  /* ── Tabs ─────────────────────────── */
  .tabs { display: flex; align-items: end; gap: .2rem; background: var(--bg); padding: .55rem .7rem 0; overflow-x: auto; border-bottom: 1px solid var(--border); }
  .tab { background: var(--bg-soft); color: var(--text-dim); border: 1px solid var(--border); border-bottom: 0; padding: .5rem .85rem; border-radius: var(--radius) var(--radius) 0 0; display: flex; gap: .5rem; align-items: center; white-space: nowrap; transition: background .15s, color .15s; }
  .tab:hover { background: var(--bg-hover); color: var(--text); }
  .tab.aktiv { background: var(--bg-card); color: var(--text); font-weight: 600; }
  .tab .tab-icon, .eintrag .icon-wrap { color: #6b7385; transition: color .2s; }
  [data-zustand="laeuft"] .tab-icon, [data-zustand="laeuft"] .icon-wrap { color: var(--erfolg); }
  [data-zustand="startet"] .tab-icon, [data-zustand="startet"] .icon-wrap { color: var(--warnung); animation: puls 1s infinite; }
  [data-zustand="abgestuerzt"] .tab-icon, [data-zustand="abgestuerzt"] .icon-wrap { color: var(--fehler); }
  .tab[style*="--akzent"] { border-top: 3px solid var(--akzent); }
  .tab[style*="--akzent"]:not(.aktiv) { background: color-mix(in srgb, var(--akzent) 18%, var(--bg-soft)); color: var(--text); }
  .tab[style*="--akzent"].aktiv { box-shadow: inset 0 -3px 0 var(--akzent); }
  .tab .x { opacity: .45; margin-left: .2rem; font-size: 1rem; line-height: 1; padding: .1rem .3rem; border-radius: 4px; transition: opacity .15s, background .15s; }
  .tab .x:hover { opacity: 1; background: rgba(255,255,255,.08); }
  .tab.alle { background: transparent; border: 1px dashed var(--border); border-radius: 8px; padding: .35rem .75rem; color: var(--text-dim); font-size: .85rem; display: flex; gap: .4rem; align-items: center; transition: color .15s, border-color .15s; }
  .tab.alle:hover { color: var(--fehler); border-color: var(--fehler); }
  .tab.theme-toggle { background: transparent; border: 1px solid var(--border); margin-left: auto; margin-bottom: .25rem; border-radius: 8px; padding: .35rem .55rem; color: var(--text-dim); font-size: .85rem; display: flex; gap: .4rem; align-items: center; transition: color .15s, border-color .15s; }
  .tab.theme-toggle:hover { color: var(--text); border-color: var(--akzent-default); }
  .tab.alle { margin-bottom: .25rem; }
  /* ── Layout ───────────────────────── */
  .flaeche { display: grid; grid-template-columns: 16rem 1fr; min-height: 0; background: var(--bg-card); }
  .seite { background: var(--bg-soft); border-right: 1px solid var(--border); padding: .9rem .7rem; overflow: auto; }
  .seite h4 { margin: .1rem .3rem .7rem; font-size: .72rem; color: var(--text-dim); text-transform: uppercase; letter-spacing: .08em; font-weight: 700; display: flex; align-items: center; gap: .4rem; }
  .seite ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .15rem; }
  .eintrag { display: flex; align-items: center; gap: .55rem; padding: .45rem .55rem; border-radius: 8px; cursor: pointer; font-size: .9rem; transition: background .12s; border-left: 3px solid transparent; }
  .eintrag:hover, .eintrag.sel { background: var(--bg-hover); }
  .eintrag.sel { border-left-color: var(--akzent, var(--akzent-default)); }
  .eintrag[style*="--akzent"] { border-left: 3px solid var(--akzent); }
  .eintrag .titel { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .eintrag.abgelehnt { cursor: default; color: var(--fehler); background: none; align-items: flex-start; }
  .eintrag.abgelehnt .icon-wrap { color: var(--fehler); }
  .eintrag small { color: var(--text-dim); display: block; font-size: .78rem; white-space: normal; }
  .leise { color: var(--text-dim); font-size: .88rem; }
  .inhalt { overflow: auto; min-height: 0; }
  /* ── Ansichten ────────────────────── */
  .ansichten { display: flex; gap: .15rem; padding: .45rem .8rem 0; background: var(--bg-soft); border-bottom: 1px solid var(--border); }
  .ansichten button { border: 0; background: none; padding: .45rem .8rem; border-bottom: 2px solid transparent; color: var(--text-dim); display: flex; align-items: center; gap: .4rem; border-radius: 6px 6px 0 0; transition: color .12s, background .12s; font-size: .88rem; }
  .ansichten button:hover { color: var(--text); background: var(--bg-hover); }
  .brain[data-ansicht="wiki"] [data-ansicht="wiki"], .brain[data-ansicht="log"] [data-ansicht="log"],
  .brain[data-ansicht="chat"] [data-ansicht="chat"], .brain[data-ansicht="einstellungen"] [data-ansicht="einstellungen"] { border-bottom-color: var(--akzent, var(--akzent-default)); color: var(--text); font-weight: 600; }
  .ansicht { display: none; }
  .brain[data-ansicht="wiki"] .a-wiki, .brain[data-ansicht="log"] .a-log,
  .brain[data-ansicht="chat"] .a-chat, .brain[data-ansicht="einstellungen"] .a-einstellungen { display: block; }
  .wikileiste { display: flex; align-items: center; gap: .6rem; padding: .35rem .8rem; background: var(--bg-soft); border-bottom: 1px solid var(--border); }
  .wikileiste .zweit { margin: 0; padding: .3rem .7rem; text-decoration: none; color: var(--text-dim); font-size: .84rem; display: inline-flex; align-items: center; gap: .35rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: 7px; transition: color .12s, border-color .12s; }
  .wikileiste .zweit:hover { color: var(--text); border-color: var(--akzent, var(--akzent-default)); }
  .wikileiste .eigener-tab { margin-left: auto; }
  .brain .nur-aus, .brain .nur-an { display: none; }
  .brain[data-zustand="gestoppt"] .nur-aus, .brain[data-zustand="abgestuerzt"] .nur-aus,
  .brain[data-zustand="startet"] .nur-an, .brain[data-zustand="laeuft"] .nur-an { display: inline-flex; }
  .brain[data-ansicht="wiki"] .a-wiki { display: flex; flex-direction: column; height: calc(100vh - 6.5rem); }
  iframe.wiki { flex: 1; width: 100%; border: 0; background: var(--iframe-bg); }
  /* ── Mitte / Log / Buttons ────────── */
  .mitte { place-items: center; align-content: center; justify-items: center; min-height: 60vh; padding: 2rem; text-align: center; }
  .a-chat .mitte, .a-einstellungen .mitte { display: grid; }
  .mitte h2 { font-size: 1.5rem; margin: .3rem 0; font-weight: 700; }
  .primaer { background: var(--akzent, var(--akzent-default)); color: #fff; border: 0; padding: .7rem 1.6rem; border-radius: 8px; font-size: 1rem; margin: .5rem; text-decoration: none; display: inline-flex; align-items: center; gap: .5rem; transition: filter .15s, transform .1s; box-shadow: var(--shadow); }
  .primaer:hover { filter: brightness(1.15); }
  .primaer:active { transform: scale(.97); }
  .zweit { background: var(--bg-card); border: 1px solid var(--border); padding: .5rem 1rem; border-radius: 8px; margin: .3rem; color: var(--text); display: inline-flex; align-items: center; gap: .4rem; transition: border-color .12s, background .12s; }
  .zweit:hover { border-color: var(--akzent, var(--akzent-default)); background: var(--bg-hover); }
  .log { text-align: left; background: var(--log-bg); color: var(--log-text); padding: .9rem; border-radius: 8px; font-size: .8rem; font-family: var(--font-mono); width: min(42rem, 90vw); min-height: 6rem; max-height: 20rem; overflow: auto; white-space: pre-wrap; margin: .8rem 0; border: 1px solid var(--border); }
  .schalter { font-weight: 600; display: inline-flex; align-items: center; gap: .5rem; cursor: pointer; }
  .schalter input { accent-color: var(--akzent, var(--akzent-default)); width: 1.1rem; height: 1.1rem; }
  .ursache { color: var(--fehler); font-weight: 600; }
  .inhaltsblock { padding: 1.5rem 2rem; }
  .inhaltsblock .log { width: auto; max-width: 60rem; }
  .leer { max-width: 42rem; margin: 3rem auto; padding: 0 1rem; color: var(--text-dim); }
  .toast { position: fixed; top: 1rem; right: 1rem; background: var(--bg-card); color: var(--text); border: 1px solid var(--border); padding: .6rem 1rem; border-radius: 8px; font-size: .88rem; max-width: 22rem; box-shadow: var(--shadow); z-index: 100; }
`;

const SKRIPT = String.raw`
const token = document.querySelector('meta[name="brain-token"]').content;
// Theme: gespeicherte Wahl, sonst System-Einstellung (prefers-color-scheme).
const themeToggle = document.getElementById("theme-toggle");
const ICON_SUN = ${JSON.stringify(ICON.sun)};
const ICON_MOON = ${JSON.stringify(ICON.moon)};
const ICON_MONITOR = ${JSON.stringify(ICON.monitor)};
const systemIstHell = () => matchMedia("(prefers-color-scheme: light)").matches;
function effektivesTheme(mode) { return mode === "system" ? (systemIstHell() ? "light" : "dark") : mode; }
function setTheme(mode) {
  document.body.dataset.theme = effektivesTheme(mode);
  try { localStorage.setItem("brain-theme", mode); } catch {}
  const icons = { system: ICON_MONITOR, light: ICON_SUN, dark: ICON_MOON };
  const labels = { system: "System", light: "Zum dunklen Modus wechseln", dark: "Zum hellen Modus wechseln" };
  themeToggle.innerHTML = icons[mode] || ICON_MONITOR;
  themeToggle.title = "Farbschema: " + labels[mode];
}
let gespeicherterModus = null;
try { gespeicherterModus = localStorage.getItem("brain-theme"); } catch {}
if (!gespeicherterModus || !["system", "light", "dark"].includes(gespeicherterModus)) gespeicherterModus = "system";
setTheme(gespeicherterModus);
themeToggle.addEventListener("click", () => {
  const modus = localStorage.getItem("brain-theme") || "system";
  setTheme(modus === "system" ? "light" : modus === "light" ? "dark" : "system");
});
matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
  const modus = localStorage.getItem("brain-theme") || "system";
  if (modus === "system") setTheme("system");
});
const text = ${JSON.stringify(ZUSTANDSTEXT)};
const aufruf = (pfad) => fetch(pfad, { method: "POST", headers: { "${TOKEN_KOPF}": token } })
  .then((r) => { if (!r.ok) meldung("Aufruf abgelehnt (" + r.status + ")."); });
const meldung = (t) => { const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 4000); };
const flaechen = [...document.querySelectorAll(".brain")];
const flaeche = (n) => flaechen.find((f) => f.dataset.name === n);
const eintrag = (n) => document.querySelector('.seite .eintrag[data-name="' + n + '"]');
const leiste = document.getElementById("tabs");
const gespeichert = () => { try { return JSON.parse(sessionStorage.getItem("offen") || "[]"); } catch { return []; } };
let offen = gespeichert().filter(flaeche);
let gewaehlt = decodeURIComponent(location.hash.slice(1));
if (!flaeche(gewaehlt)) gewaehlt = offen[0] || "";
if (gewaehlt && !offen.includes(gewaehlt)) offen.push(gewaehlt);

function zeichne() {
  sessionStorage.setItem("offen", JSON.stringify(offen));
  leiste.querySelectorAll(".tab[data-name]").forEach((t) => t.remove());
  const anker = document.getElementById("theme-toggle");
  for (const n of offen) {
    const f = flaeche(n);
    const t = document.createElement("button");
    t.className = "tab" + (n === gewaehlt ? " aktiv" : "");
    t.dataset.name = n; t.dataset.zustand = f.dataset.zustand;
    if (f.style.getPropertyValue("--akzent")) { t.style.setProperty("--akzent", f.style.getPropertyValue("--akzent")); t.style.setProperty("--akzent-text", f.style.getPropertyValue("--akzent-text")); }
    t.innerHTML = '<span class="icon-wrap tab-icon">${ICON.brain}</span><span class="t"></span><span class="x" title="Tab schließen">×</span>';
    t.querySelector(".t").textContent = f.dataset.titel;
    leiste.insertBefore(t, anker);
  }
  flaechen.forEach((f) => { f.hidden = f.dataset.name !== gewaehlt; });
  if (gewaehlt) wiki(gewaehlt, flaeche(gewaehlt).dataset.zustand, flaeche(gewaehlt).dataset.zustand);
  document.querySelectorAll(".seite .eintrag[data-name]").forEach((e) => e.classList.toggle("sel", e.dataset.name === gewaehlt));
  document.querySelectorAll("#leer-hinweis, #leer-text").forEach((e) => { e.hidden = !!gewaehlt; });
  if (gewaehlt) { history.replaceState(null, "", "#" + encodeURIComponent(gewaehlt)); holeLog(gewaehlt); }
}
const waehle = (n, startenWennGestoppt) => {
  if (!flaeche(n)) return;
  if (!offen.includes(n)) offen.push(n);
  gewaehlt = n;
  zeichne();
  if (startenWennGestoppt && flaeche(n).dataset.zustand === "gestoppt") aufruf("/api/brains/" + encodeURIComponent(n) + "/start");
};
const schliesse = (n) => { offen = offen.filter((o) => o !== n); if (gewaehlt === n) gewaehlt = offen[0] || ""; zeichne(); };

async function holeLog(n) {
  try {
    const r = await fetch("/api/log/" + encodeURIComponent(n));
    if (!r.ok) return;
    const z = (await r.json()).zeilen.join("\n") || "(noch keine Ausgabe)";
    flaeche(n).querySelectorAll("pre.log").forEach((p) => { p.textContent = z; p.scrollTop = p.scrollHeight; });
  } catch {}
}
// Rahmen des Wikis: gestoppt = leer (nie neu laden, das startete das Brain); startet und abgestürzt = neu laden (Warte-
// bild und Fehlerseite des Proxys); läuft = laden, falls der Rahmen leer ist (Warte- und Fehlerseite laden selbst nach).
// Nur für geöffnete Brains; ein Brain ohne Tab lädt nichts.
const wikiUrl = (r) => location.protocol + "//" + location.hostname + ":" + r.dataset.port + "/";
function wiki(n, zustand, vorher) {
  const f = flaeche(n), r = f && f.querySelector("iframe.wiki");
  if (!r || !offen.includes(n)) return;
  const leer = r.getAttribute("src") === "about:blank";
  if (zustand === "gestoppt") { if (!leer) r.src = "about:blank"; return; }
  if (leer || (vorher !== zustand && zustand !== "laeuft")) r.src = wikiUrl(r);
}
const zeigen = (e) => {
  const f = flaeche(e.name);
  if (!f) return;
  const vorher = f.dataset.zustand;
  f.dataset.zustand = e.zustand;
  f.querySelectorAll(".ursache").forEach((u) => { u.textContent = e.ursache || (e.zustand === "abgestuerzt" ? "Ursache unbekannt." : ""); u.hidden = e.zustand !== "abgestuerzt"; });
  f.querySelectorAll(".zustandstext").forEach((z) => { z.textContent = text[e.zustand]; });
  const s = eintrag(e.name); if (s) { s.dataset.zustand = e.zustand; s.title = text[e.zustand]; }
  const t = leiste.querySelector('.tab[data-name="' + e.name + '"]'); if (t) t.dataset.zustand = e.zustand;
  wiki(e.name, e.zustand, vorher);
  if (e.name === gewaehlt) holeLog(e.name);
};

document.querySelector(".seite").addEventListener("click", (ev) => {
  const e = ev.target.closest(".eintrag[data-name]");
  if (e) waehle(e.dataset.name, true);
});
document.querySelector(".seite").addEventListener("keydown", (ev) => {
  const e = ev.target.closest(".eintrag[data-name]");
  if (e && ev.key === "Enter") waehle(e.dataset.name, true);
});
leiste.addEventListener("click", (ev) => {
  const t = ev.target.closest(".tab[data-name]");
  if (!t) return;
  if (ev.target.closest(".x")) schliesse(t.dataset.name); else waehle(t.dataset.name, false);
});
document.querySelector(".inhalt").addEventListener("click", (ev) => {
  const f = ev.target.closest(".brain");
  if (!f) return;
  const a = ev.target.closest(".ansichten [data-ansicht]");
  if (a) { f.dataset.ansicht = a.dataset.ansicht; if (a.dataset.ansicht === "log") holeLog(f.dataset.name); return; }
  const k = ev.target.closest("[data-aktion]");
  if (k) aufruf("/api/brains/" + encodeURIComponent(f.dataset.name) + "/" + k.dataset.aktion);
});
document.querySelector(".inhalt").addEventListener("change", (ev) => {
  const c = ev.target.closest("input.autostart");
  if (!c) return;
  fetch("/api/brains/" + encodeURIComponent(c.dataset.name) + "/autostart/" + (c.checked ? "an" : "aus"), { method: "POST", headers: { "${TOKEN_KOPF}": token } })
    .then((r) => { if (!r.ok) { c.checked = !c.checked; meldung("Schalter nicht gespeichert (" + r.status + ")."); } })
    .catch(() => { c.checked = !c.checked; meldung("Schalter nicht gespeichert."); });
});
document.getElementById("alle-stoppen").addEventListener("click", () => aufruf("/api/stop-alle"));
const strom = new EventSource("/api/ereignisse");
strom.onmessage = (m) => { const d = JSON.parse(m.data); (Array.isArray(d) ? d : [d]).forEach(zeigen); };
setInterval(() => { if (gewaehlt && flaeche(gewaehlt).dataset.zustand === "startet") holeLog(gewaehlt); }, 1000);
zeichne();
`;

export function portalSeite(
  karten: Karte[],
  zustaende: ZustandsEintrag[],
  token: string,
  /** Letzte Logzeilen je Brain-Name (für die erste Darstellung; danach holt die Seite sie nach). */
  logs: Record<string, string[]> = {},
  /** Schalter autostart je Brain-Name (nur Brains mit Registry-Eintrag; ohne Angabe gibt es keinen Schalter). */
  autostart: Record<string, boolean> = {},
): string {
  const nachName = new Map(zustaende.map((z) => [z.name, z]));
  const leiste = karten.map((k) => seitenleiste(k, nachName.get(k.name))).join("\n");
  const flaechen = karten
    .filter((k): k is LesbareKarte => "port" in k)
    .map((k) => brainFlaeche(k, nachName.get(k.name), logs[k.name] ?? [], autostart[k.name]))
    .join("\n");
  const leer = karten.every((k) => k.name === BEISPIEL_NAME)
    ? `\n      <p class="leer" id="leer-text">Es ist noch kein Brain eingerichtet (außer der Beispiel-Instanz). Ein neues Brain legt <code>./brain anlegen &lt;zielpfad&gt;</code> an; ein vorhandenes richtet <code>./brain einrichten --engine &lt;engine&gt;</code> im Brain-Ordner ein (Skill <code>brain-einrichten</code>). Danach das Portal neu starten (<code>./startBrainUI.sh</code>).</p>`
    : "";
  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="brain-token" content="${maskiert(token)}">
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237c6cf0' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 18V5'/%3E%3Cpath d='M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4'/%3E%3Cpath d='M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294'/%3E%3Cpath d='M17.996 5.125a4 4 0 0 1 2.526 5.77'/%3E%3Cpath d='M18 18a4 4 0 0 0 2-7.465'/%3E%3Cpath d='M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517'/%3E%3Cpath d='M6 18a4 4 0 0 1-2-7.465'/%3E%3Cpath d='M6.004 5.125a4 4 0 0 0-2.526 5.77'/%3E%3C/svg%3E">
  <title>Brains</title>
  <style>${STIL}</style>
</head>
<body>
  <script>try{var m=localStorage.getItem("brain-theme")||"system";if(["light","dark"].indexOf(m)<0)m="system";var e=m==="system"?(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"):m;document.body.dataset.theme=e}catch(e){document.body.dataset.theme="dark"}</script>
  <div class="shell">
    <div class="tabs" id="tabs"><button class="tab theme-toggle" id="theme-toggle" title="Farbschema: System">${ICON.monitor}</button><button class="tab alle" id="alle-stoppen" title="Alle Brains stoppen">${ICON.square}<span>alle stoppen</span></button></div>
    <div class="flaeche">
      <aside class="seite">
        <h4>Brains</h4>
        <ul>
${leiste}
        </ul>
      </aside>
      <main class="inhalt">
      <div class="mitte" id="leer-hinweis"><p class="leise">Brain in der Seitenleiste wählen; ein gestopptes Brain startet dabei.</p></div>${leer}
${flaechen}
      </main>
    </div>
  </div>
  <script>${SKRIPT}</script>
</body>
</html>
`;
}
