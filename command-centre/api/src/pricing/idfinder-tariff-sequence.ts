export interface IdFinderSequenceDatabase {
  query<T = { sequence: number | string }>(
    sql: string,
    values?: readonly unknown[],
  ): Promise<{ rows: T[] }>;
}

/**
 * Allocates one sequence using a single atomic UPDATE ... RETURNING.
 * Call inside the same transaction as snapshot publication. Gaps are safe;
 * sequence reuse is not. No existing service-price sequence is consulted.
 */
export async function allocateIdFinderSnapshotSequence(
  tx: IdFinderSequenceDatabase,
): Promise<number> {
  const result = await tx.query<{ sequence: number | string }>(
    `UPDATE idfinder_tariff_snapshot_sequence
     SET last_sequence = last_sequence + 1, updated_at = now()
     WHERE singleton = true
     RETURNING last_sequence AS sequence`,
  );
  const raw = result.rows[0]?.sequence;
  const sequence = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new Error("idfinder_snapshot_sequence_unavailable");
  }
  return sequence;
}
