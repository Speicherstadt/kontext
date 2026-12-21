/**
 * Eine Abfrage Seite für Seite nach Position (RFC 8620 §5.5, `position` und `limit`), bis eine
 * Seite weniger Ids bringt als `size`: dann kommt nichts mehr.
 */

/** Alle Seiten der Abfrage, die erste bei Position 0, je `size` weiter. */
export const queryPages = async <P extends { ids: readonly unknown[] }>(
  size: number,
  readPage: (position: number) => Promise<P>,
): Promise<P[]> => {
  const pages: P[] = [];
  // let: Cursor der Abfrage; eine Schleife liest hier klarer als Rekursion.
  for (let position = 0; ; position += size) {
    const page = await readPage(position);
    pages.push(page);
    if (page.ids.length < size) return pages;
  }
};
