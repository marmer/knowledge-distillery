// Datenform des Leitfadens je arc42-Kapitel (#330).
export type LeitfadenDaten = {
  /** Wofür das Kapitel da ist. */
  zweck: string;
  /** Form, in der das Kapitel standardmäßig geschrieben wird. */
  standardform: string;
  /** Prüffragen; die Ziel-Seite kann sie ergänzen oder überschreiben. */
  pruefFragen: string[];
  /** Kleinste passende Darstellung (Empfehlung, keine Pflicht). */
  darstellung: string;
};
