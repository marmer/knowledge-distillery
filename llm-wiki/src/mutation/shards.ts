// Aufteilung der Positivliste in Shards für den Wochenlauf (ADR 0011, Ticket #45): je Shard ein eigener Job, damit
// kein Job das Zeitlimit eines Laufs reißt. Verteilt wird nach Dateigröße, als Näherung für die Zahl der Mutanten.

export type Quelle = { datei: string; groesse: number };

/**
 * Verteilt die Quellen greedy auf höchstens `anzahl` Shards: die größte Datei zuerst, jeweils in den Shard mit der
 * kleinsten Summe. Gleichstand entscheidet die Reihenfolge der Shards, damit das Ergebnis deterministisch bleibt.
 * Leere Shards entfallen.
 */
export function planeShards(quellen: Quelle[], anzahl: number): string[][] {
  const shards = Array.from({ length: Math.min(anzahl, quellen.length) }, () => ({
    summe: 0,
    dateien: [] as string[],
  }));
  const sortiert = [...quellen].sort((a, b) => b.groesse - a.groesse || a.datei.localeCompare(b.datei));
  for (const { datei, groesse } of sortiert) {
    const ziel = shards.reduce((kleinster, shard) => (shard.summe < kleinster.summe ? shard : kleinster), shards[0]);
    ziel.dateien.push(datei);
    ziel.summe += groesse;
  }
  return shards.map((shard) => shard.dateien.toSorted((a, b) => a.localeCompare(b)));
}
