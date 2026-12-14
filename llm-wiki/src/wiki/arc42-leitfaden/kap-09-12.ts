// Leitfaden-Daten der arc42-Kapitel 9–12 (#332). Quelle: arc42-Tipps zu Kapitel 9 bis 12 (9-1 bis 9-8,
// 10-2 bis 10-7, 11-1 bis 11-6, 12-3 und 12-5), siehe docs/research/quartz-darstellungen-und-arc42.md.
// Die Darstellung ist eine Empfehlung, keine Pflicht.
import type { LeitfadenDaten } from "./typ.ts";

export const KAPITEL_9_BIS_12: Record<number, LeitfadenDaten> = {
  9: {
    zweck:
      "Die wichtigsten Architekturentscheidungen mit Begründung festhalten, damit spätere Leser sie nachvollziehen können.",
    standardform:
      "Je Entscheidung eine Seite (ADR nach Nygard: Titel, Status, Kontext, Entscheidung, Folgen, Alternativen) mit Datum; das Kapitel selbst führt sie als Liste oder Tabelle (Titel, Status, Datum) mit Links auf die Seiten.",
    pruefFragen: [
      "Hat jede Entscheidung eine eigene Seite mit Titel, Status und Datum?",
      "Ist nur Relevantes dokumentiert, also Entscheidungen mit großer Wirkung, hohem Aufwand oder Risiko?",
      "Sind Kontext und Entscheidungskriterien genannt?",
      "Sind verworfene Alternativen mit Begründung genannt?",
      "Sind die Folgen der Entscheidung (Vor- und Nachteile) beschrieben?",
      "Trägt jede Entscheidung einen Beleg, oder ist sie als Annahme gekennzeichnet?",
      "Ist erkennbar, welche Entscheidung welche ersetzt (Status überholt, ersetzt durch)?",
    ],
    darstellung:
      "Tabelle (Titel, Status, Datum) im Kapitel und je Entscheidung eine Seite; eine Mindmap nur bei vielen verwandten Entscheidungen.",
  },
  10: {
    zweck:
      "Alle relevanten Qualitätsanforderungen, auch die nicht unter den Top-Qualitätszielen in Kapitel 1, konkret und überprüfbar festhalten. Anforderungen aus Qualitätsworkshops gehören hierher.",
    standardform:
      "Überblick als Tabelle nach Qualitätskategorie (Kategorie, Beschreibung); darunter Tabelle der Qualitätsszenarien mit fester Kennung je Zeile (Kennung, Kategorie, Quelle oder Stimulus, Kontext, Antwort, Metrik, Beleg). Anforderungen aus Workshops werden als Szenario aufgenommen, mit dem Workshop als Beleg.",
    pruefFragen: [
      "Hat jedes Szenario eine feste Kennung, die sich nicht ändert?",
      "Ist jede Anforderung als Szenario mit Kontext, Stimulus und messbarer Antwort formuliert?",
      "Sind Nutzungs-, Änderungs- und Fehlerszenarien vertreten?",
      "Sind die Qualitätsziele aus Kapitel 1 hier mit ihren Szenarien verfeinert?",
      "Sind Anforderungen aus Workshops aufgenommen, mit dem Workshop als Beleg?",
      "Ist jede Anforderung nach Priorität geordnet oder gewichtet?",
    ],
    darstellung: "Tabelle; eine Mindmap für den Überblick der Kategorien nur bei vielen Kategorien.",
  },
  11: {
    zweck: "Bekannte technische Risiken und technische Schulden benennen, bewerten und mit Maßnahmen verbinden.",
    standardform:
      "Tabelle mit fester Kennung je Zeile (Kennung, Risiko oder Schuld, Priorität, Maßnahme, Verantwortlicher, Beleg), nach Priorität geordnet.",
    pruefFragen: [
      "Hat jede Zeile eine feste Kennung?",
      "Ist je Risiko oder Schuld Eintrittswahrscheinlichkeit und Auswirkung (Priorität) genannt?",
      "Gibt es zu jedem Eintrag eine Maßnahme und einen Verantwortlichen?",
      "Sind Risiken und technische Schulden unterschieden?",
      "Wurde nach Risiken bei Stakeholdern, Schnittstellen, Prozessen, Daten und Quellcode gesucht?",
      "Trägt jede Zeile einen Beleg?",
    ],
    darstellung: "Tabelle (Kennung, Risiko, Priorität, Maßnahme); kein Diagramm.",
  },
  12: {
    zweck: "Fachbegriffe des Systems einheitlich definieren, damit alle Beteiligten dasselbe meinen.",
    standardform:
      "Tabelle mit fester Kennung je Zeile (Kennung, Begriff, Definition, ggf. Übersetzung oder Synonym, Beleg); kompakt, nur Begriffe, die Missverständnisse auslösen.",
    pruefFragen: [
      "Hat jede Zeile eine feste Kennung?",
      "Ist jeder Begriff eindeutig und knapp definiert?",
      "Sind nur Begriffe aufgenommen, die Verwechslung auslösen können?",
      "Sind Synonyme und Übersetzungen genannt, und ist ein Vorzugsbegriff gewählt?",
      "Trägt jede Definition einen Beleg?",
      "Stimmen Begriffe mit der Verwendung in den anderen Kapiteln überein?",
    ],
    darstellung: "Tabelle; bei vielen verbundenen Begriffen zusätzlich ein erDiagram oder classDiagram.",
  },
};
