type Change = { added: number[]; removed: number[] };

type Flight = { from: { id: number } | null; to: { id: number } | null };

export const compareStamps = (log: Flight[], recorded: number[] | null) => {
  const airports = new Set<number>();
  for (const { from, to } of log) {
    if (from) airports.add(from.id);
    if (to) airports.add(to.id);
  }
  if (!recorded) return { initial: true, added: [...airports], removed: [] };
  const removed = recorded.filter((id) => !airports.delete(id));
  if (!airports.size && !removed.length) return null;
  return { initial: false, added: [...airports], removed };
};

/*
 * Two devices may have started with different logs. Apply only the changes
 * this one observed, and let the first device to record an airport show it.
 */
export const applyStamps = (recorded: number[], { added, removed }: Change) => {
  const airports = new Set(recorded);
  const fresh = added.filter((id) => !airports.has(id));
  for (const id of removed) airports.delete(id);
  for (const id of added) airports.add(id);
  return { airportIds: [...airports], fresh };
};
