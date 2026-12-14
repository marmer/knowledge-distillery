// Leitfaden-Daten der arc42-Kapitel 1–4 (#330). Quelle: arc42-Doku, Kapitel 1–4 (Form und Tipps),
// siehe docs/research/quartz-darstellungen-und-arc42.md. Die Darstellung ist eine Empfehlung, keine Pflicht.
import type { LeitfadenDaten } from "./typ.ts";

export const KAPITEL_1_BIS_4: Record<number, LeitfadenDaten> = {
  1: {
    zweck:
      "Kurzüberblick über Aufgabe und Anforderungen des Systems, die wichtigsten Qualitätsziele und die Stakeholder.",
    standardform:
      "Kurzbeschreibung (wenige Sätze, nur wesentliche Aufgaben, ggf. als Tabelle der Anwendungsfälle); Tabelle der Qualitätsziele nach Priorität (Top 3–5, je mit Szenario); Stakeholder-Tabelle (Rolle, Kontakt, Erwartung).",
    pruefFragen: [
      "Ist die Aufgabe des Systems in wenigen Sätzen und mit Beleg beschrieben?",
      "Sind nur die wesentlichen fachlichen Anforderungen genannt, nicht alle?",
      "Sind es höchstens fünf Qualitätsziele, nach Priorität geordnet, je mit Szenario oder Messgröße?",
      "Hat jedes Qualitätsziel eine Quelle (Stakeholder oder Dokument) als Beleg?",
      "Ist jeder Stakeholder mit Rolle, Erwartung und Kontakt (oder Verantwortlichem) genannt?",
    ],
    darstellung:
      "Tabellen (Qualitätsziele, Stakeholder) und nummerierte Liste; ein Flowchart nur bei einem echten Ablauf.",
  },
  2: {
    zweck:
      "Rahmenbedingungen, die Entscheidungsfreiheit einschränken: technische, organisatorische und Konventionen, samt ihren Folgen.",
    standardform:
      "Einfache Tabellen je Kategorie (technische, organisatorische/politische Rahmenbedingungen, Konventionen) mit Name, Erläuterung und Folge für die Architektur.",
    pruefFragen: [
      "Sind die Rahmenbedingungen nach technisch, organisatorisch und Konventionen getrennt?",
      "Ist je Rahmenbedingung erklärt, was sie bedeutet und welche Folge sie für die Architektur hat?",
      "Ist unterschieden, was gesetzt (unverhandelbar) und was nur gewünscht ist?",
      "Trägt jede Rahmenbedingung einen Beleg und einen Verantwortlichen oder Auftraggeber?",
      "Fehlen übliche Bereiche wie Hosting, Authentifizierung, Datenbank, Integration, Frist oder Budget?",
    ],
    darstellung: "Tabelle je Kategorie; kein Diagramm.",
  },
  3: {
    zweck:
      "Grenze des Systems zur Umwelt: Nachbarsysteme und Akteure, fachlich (Datenflüsse) und technisch (Kanäle, Protokolle).",
    standardform:
      "Tabelle der Nachbarsysteme mit Richtung (ein, aus, beide), Technologie, Takt (Echtzeit, Stapel, Intervall), Verantwortlichem und Beleg; fachlicher und technischer Kontext getrennt; darunter bei vielen Partnern ein Kontextdiagramm.",
    pruefFragen: [
      "Sind alle externen Schnittstellen und Nachbarsysteme genannt, auch Akteure und Datenquellen?",
      "Hat jedes Nachbarsystem eine Richtung (was fließt hinein, was heraus)?",
      "Ist je Nachbarsystem die Technologie oder das Protokoll der Schnittstelle genannt?",
      "Ist je Nachbarsystem der Takt (Echtzeit, Stapel, Intervall) genannt?",
      "Ist je Nachbarsystem ein Verantwortlicher auf Seite des Nachbarn genannt?",
      "Trägt jede Zeile einen Beleg auf die Quelle?",
      "Sind fachlicher Kontext (Datenflüsse) und technischer Kontext (Kanäle) getrennt?",
      "Sind riskante Schnittstellen gekennzeichnet, und gibt es bei vielen Partnern eine Gruppierung?",
    ],
    darstellung:
      "Tabelle (Nachbarsystem, Richtung, Technologie, Takt, Verantwortlicher, Beleg); ab etwa fünf Partnern zusätzlich ein flowchart LR oder C4Context.",
  },
  4: {
    zweck: "Die grundlegenden Lösungsansätze, die die Architektur prägen, und ihr Bezug zu den Qualitätszielen.",
    standardform:
      "Kurze Tabelle oder Liste: Qualitätsziel, Szenario, Lösungsansatz, Verweis auf Details (Konzept, Sicht, Entscheidung).",
    pruefFragen: [
      "Ist zu jedem Qualitätsziel aus Kapitel 1 mindestens ein Lösungsansatz genannt?",
      "Ist jeder Lösungsansatz begründet und kurz gehalten?",
      "Verweist jeder Ansatz auf Details (Bausteine, Konzepte, Entscheidungen)?",
      "Sind die Ansätze mit einem Beleg versehen oder als Annahme gekennzeichnet?",
    ],
    darstellung: "Tabelle; kein Diagramm.",
  },
};
