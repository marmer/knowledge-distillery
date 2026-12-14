// Leitfaden-Daten der arc42-Kapitel 5–8 (#331). Quelle: arc42-Doku, Kapitel 5–8 (Form und Tipps 5-3, 5-5, 5-7,
// 5-13 bis 5-15, 5-20, 5-27; 6-2, 6-3, 6-7, 6-9, 6-11; 7-3, 7-4, 7-7, 7-8; 8-4 bis 8-7, 8-11),
// siehe docs/research/quartz-darstellungen-und-arc42.md. Die Darstellung ist eine Empfehlung, keine Pflicht.
import type { LeitfadenDaten } from "./typ.ts";

export const KAPITEL_5_BIS_8: Record<number, LeitfadenDaten> = {
  5: {
    zweck:
      "Statische Zerlegung des Systems in Bausteine (Module, Komponenten, Schnittstellen) als Hierarchie aus Blackbox und Whitebox, mit Verantwortung je Baustein.",
    standardform:
      "Ebene 1 (Whitebox des Gesamtsystems) immer; darunter nur wenige wichtige Bausteine verfeinern. Eine Seite je Baustein: Verantwortung, Schnittstellen, Verweis auf den Code (Verzeichnis oder Paket), Drittsoftware gekennzeichnet. Das Diagramm zeigt schlank nur Namen und Beziehungen; Details stehen in einer Tabelle daneben (Baustein, Verantwortung, Schnittstellen, Code).",
    pruefFragen: [
      "Gibt es Ebene 1 mit allen Bausteinen des Systems, und ist sie vollständig?",
      "Hat jeder Baustein eine eigene Seite mit einer klaren Verantwortung in ein bis zwei Sätzen?",
      "Sind die Schnittstellen der Bausteine genannt und mit Kapitel 3 abgeglichen?",
      "Ist jeder Baustein einem Verzeichnis oder Paket im Code zugeordnet, und ist Drittsoftware gekennzeichnet?",
      "Sind nur die wichtigen Bausteine verfeinert, nicht alle?",
      "Zeigt das Diagramm nur Namen und Beziehungen, und stehen die Details in der Tabelle daneben?",
      "Trägt jede Aussage zu Bausteinen einen Beleg, und fehlt kein Baustein, der in anderen Kapiteln vorkommt?",
    ],
    darstellung:
      "Tabelle auf Ebene 1 (Baustein, Verantwortung, Schnittstellen, Code); bei Zusammenspiel ein schlankes flowchart mit subgraph für die Whitebox, bei Bedarf C4Container; classDiagram erst auf Ebene 3. Eine Seite je Baustein.",
  },
  6: {
    zweck:
      "Zeigt, wie Bausteine zur Laufzeit zusammenwirken: wichtige Anwendungsfälle, kritische Schnittstellen, Betrieb (Start, Stop) und Fehlerfälle.",
    standardform:
      "Nur wenige, ausgewählte Szenarien, eine Seite je Szenario, schematisch statt detailliert: Auslöser, Beteiligte (Bausteine aus Kapitel 5), nummerierte Schritte, Ergebnis, Fehlerfall. Das Diagramm bleibt schlank; die Details der Schritte stehen in einer Tabelle daneben.",
    pruefFragen: [
      "Sind nur die wenigen wichtigen Szenarien beschrieben (Anwendungsfälle, kritische Schnittstellen, Betrieb, Fehlerfälle)?",
      "Hat jedes Szenario eine eigene Seite mit Auslöser, Beteiligten, Schritten und Ergebnis?",
      "Kommen die Beteiligten als Bausteine aus Kapitel 5 vor, und sind sie dort verlinkt?",
      "Sind Start, Stop und mindestens ein Fehlerfall beschrieben?",
      "Ist das Szenario schematisch gehalten, ohne jedes Detail?",
      "Trägt jedes Szenario einen Beleg auf die Quelle oder ist es als Annahme gekennzeichnet?",
    ],
    darstellung:
      "Nummerierte Schrittliste; bei mehreren Beteiligten ein sequenceDiagram; Ablauf mit Verzweigung als flowchart (Swimlanes über subgraph); Lebenszyklus als stateDiagram-v2. Eine Seite je Szenario.",
  },
  7: {
    zweck:
      "Technische Infrastruktur, auf der das System läuft: Knoten, Kanäle und die Zuordnung der Bausteine zu ihnen, je Umgebung.",
    standardform:
      "Eine Seite je Umgebung (Entwicklung, Test, Produktion), bei Unterschieden je Umgebung eine eigene. Das Diagramm zeigt schlank Knoten und Verbindungen; daneben die Tabelle Baustein auf Knoten und eine Erklärung je Knoten (Zweck, Eigenschaften, Betreiber).",
    pruefFragen: [
      "Ist je Umgebung (mindestens Produktion) eine eigene Seite vorhanden?",
      "Ist jeder Knoten und jeder Kanal erklärt (Zweck, Eigenschaften, Betreiber)?",
      "Ist jeder Baustein aus Kapitel 5 einem Knoten zugeordnet (Tabelle Baustein auf Knoten)?",
      "Sind die Kanäle und Protokolle mit dem technischen Kontext aus Kapitel 3 abgeglichen?",
      "Sind Unterschiede zwischen den Umgebungen benannt?",
      "Trägt jede Angabe zur Infrastruktur einen Beleg, oder ist sie als Annahme gekennzeichnet?",
    ],
    darstellung:
      "Tabelle Baustein auf Knoten; Diagramm nur bei mehreren Knoten, schlank als C4Deployment oder flowchart mit subgraph je Knoten (Mermaid kennt kein UML-Verteilungsdiagramm). Eine Seite je Umgebung.",
  },
  8: {
    zweck:
      "Regelungen und Lösungsansätze, die an mehreren Stellen des Systems gelten (zum Beispiel Domänenmodell, Sicherheit, Fehlerbehandlung, Betrieb).",
    standardform:
      "Nur die wichtigsten Konzepte, je Konzept ein eigener Abschnitt oder eine eigene Seite: erklären, wie es funktioniert und warum, mit Verweisen auf die betroffenen Bausteine (Kapitel 5) und Begriffe im Glossar. Form frei: Text, Modellausschnitt oder Beispiel.",
    pruefFragen: [
      "Sind nur die wichtigen Konzepte beschrieben, nicht alles, was übergreifend denkbar wäre?",
      "Ist je Konzept erklärt, wie es funktioniert und warum so?",
      "Verlinkt jedes Konzept die betroffenen Bausteine, und verlinken die Bausteine zurück?",
      "Ist das Domänenmodell dokumentiert und mit dem Glossar verbunden?",
      "Trägt jedes Konzept einen Beleg oder ist es als Annahme gekennzeichnet?",
    ],
    darstellung:
      "Text mit Überschrift je Konzept; Datenmodell als erDiagram oder classDiagram, Zustände als stateDiagram-v2; sonst kein Diagramm.",
  },
};
