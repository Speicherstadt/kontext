/**
 * Eine Abfrage Seite für Seite nach Position (RFC 8620 §5.5, `position` und `limit`), bis eine
 * Seite weniger Ids bringt als `size`: dann kommt nichts mehr.
 */

/**
 * Hängt die Seiten ab `position` der Reihe nach an `pages`. Rekursiv statt mit Zähler: jede Stufe
 * beginnt erst nach dem `await` der vorigen, der Stack wächst also nicht; push in das lokale
 * Ergebnis-Array hält das Sammeln linear.
 */
const readFrom = async <P extends { ids: readonly unknown[] }>(
  pages: P[],
  size: number,
  readPage: (position: number) => Promise<P>,
  position: number,
): Promise<P[]> => {
  const page = await readPage(position);
  pages.push(page);
  return page.ids.length < size ? pages : readFrom(pages, size, readPage, position + size);
};

/** Alle Seiten der Abfrage, die erste bei Position 0, je `size` weiter. */
export const queryPages = <P extends { ids: readonly unknown[] }>(
  size: number,
  readPage: (position: number) => Promise<P>,
): Promise<P[]> => readFrom([], size, readPage, 0);
