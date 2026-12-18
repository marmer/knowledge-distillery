// Aufteilung der Positivliste in Shards für den Wochenlauf (ADR 0011, Tickets #45 und #169): je Shard ein eigener Job,
// damit kein Job das Zeitlimit eines Laufs reißt. Verteilt wird nach dem Gewicht je Datei (gemessene Laufzeit, siehe
// gewichte.ts), greedy: die schwerste Datei zuerst in den Shard mit der kleinsten Summe.

export type Quelle = { datei: string; gewicht: number };

/**
 * Verteilt die Quellen greedy (LPT) auf höchstens `anzahl` Shards: die schwerste Datei zuerst, jeweils in den Shard mit
 * der kleinsten Summe. Gleichstand entscheidet die Reihenfolge der Shards, damit das Ergebnis deterministisch bleibt.
 * Leere Shards entfallen.
 */
export function planeShards(quellen: Quelle[], anzahl: number): string[][] {
  const shards = Array.from({ length: Math.min(anzahl, quellen.length) }, () => ({
    summe: 0,
    dateien: [] as string[],
  }));
  const sortiert = [...quellen].sort((a, b) => b.gewicht - a.gewicht || a.datei.localeCompare(b.datei));
  for (const { datei, gewicht } of sortiert) {
    const ziel = shards.reduce((kleinster, shard) => (shard.summe < kleinster.summe ? shard : kleinster), shards[0]);
    ziel.dateien.push(datei);
    ziel.summe += gewicht;
  }
  return shards.map((shard) => shard.dateien.toSorted((a, b) => a.localeCompare(b)));
}
