// Changelog der Beispiel-Instanz (Spec #361, Ticket #377): abgeleitete Seite CHANGELOG.md in der Brain-Wurzel.
// Eingabe ist changelog-daten.json (gemergte Engine-Änderungen: Merge Request, Ticket, Titel, Tag). Die Datei
// aktualisiert außerhalb der Tests `dev/changelog-holen.ts` aus GitHub; `aufbereiten` erzeugt daraus
// deterministisch die Seite (neueste oben), die Regel `changelog-aktuell` vergleicht mit derselben Berechnung.
// Ohne Eingabedatei gibt es keinen Changelog (die Wurzel des Engine-Repos hat keinen).
import { existsSync, readFileSync } from "node:fs";
import { Abbruch } from "../abbruch.ts";
import { absolut } from "../wurzel.ts";

export const CHANGELOG_DATEN = "changelog-daten.json";
export const CHANGELOG = "CHANGELOG.md";

const HINWEIS = `<!-- Erzeugt von ./brain aufbereiten aus ${CHANGELOG_DATEN}. Nie von Hand bearbeiten; die Daten aktualisiert dev/changelog-holen.ts aus den gemergten Pull Requests. -->`;

export type ChangelogEintrag = { mr: number; ticket: number; titel: string; gemergt: string };
export type ChangelogDaten = { eintraege: ChangelogEintrag[] };

function gueltig(e: unknown): e is ChangelogEintrag {
  const x = e as Record<string, unknown> | null;
  return (
    !!x &&
    Number.isInteger(x.mr) &&
    Number.isInteger(x.ticket) &&
    typeof x.titel === "string" &&
    x.titel.trim() !== "" &&
    typeof x.gemergt === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(x.gemergt)
  );
}

/** Liest die Eingabedaten; null, wenn die Datei fehlt. Ungültiger Inhalt ist ein Abbruch mit klarer Meldung. */
export function ladeChangelogDaten(wurzel: string): ChangelogDaten | null {
  const pfad = absolut(wurzel, CHANGELOG_DATEN);
  if (!existsSync(pfad)) return null;
  let daten: unknown;
  try {
    daten = JSON.parse(readFileSync(pfad, "utf8"));
  } catch {
    throw new Abbruch(`${CHANGELOG_DATEN} ist kein gültiges JSON`);
  }
  const eintraege = (daten as { eintraege?: unknown } | null)?.eintraege;
  if (!Array.isArray(eintraege) || !eintraege.every(gueltig)) {
    throw new Abbruch(
      `${CHANGELOG_DATEN} ungültig: erwartet { "eintraege": [{ "mr": <nr>, "ticket": <nr>, "titel": "…", "gemergt": "JJJJ-MM-TT" }] }`,
    );
  }
  return { eintraege };
}

/** Erwartetes CHANGELOG.md; null ohne Eingabedaten. Reihenfolge der Eingabe ist ohne Einfluss. */
export function erwarteterChangelog(wurzel: string): string | null {
  const daten = ladeChangelogDaten(wurzel);
  if (daten === null) return null;
  const sortiert = [...daten.eintraege].sort((a, b) => b.gemergt.localeCompare(a.gemergt) || b.mr - a.mr);
  const teile = ["# Changelog der Engine", HINWEIS];
  if (sortiert.length === 0) teile.push("Noch keine gemergten Änderungen.");
  let tag = "";
  let zeilen: string[] = [];
  const schliesse = () => {
    if (zeilen.length > 0) teile.push(`## ${tag}\n\n${zeilen.join("\n")}`);
    zeilen = [];
  };
  for (const e of sortiert) {
    if (e.gemergt !== tag) {
      schliesse();
      tag = e.gemergt;
    }
    zeilen.push(`- ${e.titel.trim()} (MR !${e.mr}, Ticket #${e.ticket})`);
  }
  schliesse();
  return `${teile.join("\n\n")}\n`;
}

type GitlabMr = { iid: number; title: string; description?: string | null; merged_at?: string | null };

type GithubPr = { number: number; title: string; body?: string | null; mergedAt?: string | null };

/** Macht aus GitHub-Pull-Requests (`gh pr list --json number,title,body,mergedAt`) die Eingabedaten; Regeln wie bei `ausMergeRequests`. */
export function ausPullRequests(prs: GithubPr[]): ChangelogDaten {
  return ausMergeRequests(
    prs.map((pr) => ({ iid: pr.number, title: pr.title, description: pr.body, merged_at: pr.mergedAt })),
  );
}

/** Macht aus Merge-Request-Daten im GitLab-Format (Altbestand) die Eingabedaten: nur gemergte mit Ticket (`Closes #n` oder `(#n)` im Titel). */
export function ausMergeRequests(mrs: GitlabMr[]): ChangelogDaten {
  const eintraege: ChangelogEintrag[] = [];
  for (const mr of mrs) {
    if (!mr.merged_at) continue;
    const ticket = /\bCloses #(\d+)/i.exec(mr.description ?? "") ?? /\(#(\d+)\)/.exec(mr.title);
    if (!ticket) continue;
    eintraege.push({
      mr: mr.iid,
      ticket: Number(ticket[1]),
      titel: mr.title.replace(/\(#\d+\)\s*$/, "").trim(),
      gemergt: mr.merged_at.slice(0, 10),
    });
  }
  return { eintraege: eintraege.toSorted((a, b) => b.mr - a.mr) };
}
