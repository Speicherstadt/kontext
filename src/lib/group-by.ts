/**
 * Die Einträge je Schlüssel, in der Reihenfolge, in der sie vorkommen. Wie `Map.groupBy`, das
 * Safari erst ab 17.4 kennt, die App läuft ab 16.4.
 */
export const groupBy = <T, K>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> => {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
};
