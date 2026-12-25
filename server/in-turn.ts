/**
 * Schritte nacheinander, deren Zahl erst die Daten ergeben: eine Liste falten, bei der jeder
 * Schritt auf den vorigen wartet, und Seite um Seite lesen, bis keine mehr folgt. Der Zustand
 * wandert als Wert von Schritt zu Schritt; die eine Variable, die ihn dabei hält, steht hier
 * statt bei jedem Aufrufer.
 */

/**
 * Faltet `items` der Reihe nach über `step`. Wirft ein Schritt, laufen die folgenden nicht mehr,
 * und der Fehler kommt beim Aufrufer an.
 */
export const foldInTurn = async <T, S>(
  items: readonly T[],
  start: S,
  step: (state: S, item: T) => Promise<S>,
): Promise<S> => {
  // let: Der Zustand, den jeder Schritt vom vorigen übernimmt. Die Schleife hält nur ihn; ein
  // `reduce` über Promises legte für jeden Eintrag sofort einen wartenden Schritt an.
  let state = start;
  for (const item of items) state = await step(state, item);
  return state;
};

/**
 * Alle Seiten ab `cursor`: `load` liest eine Seite und sagt, wo die nächste beginnt (`next`
 * fehlt nach der letzten). Wie viele Seiten es sind, gibt ein fremder Server vor.
 */
export const pagesInTurn = async <C, P>(
  load: (cursor: C) => Promise<{ page: P; next?: C | undefined }>,
  cursor: C,
): Promise<P[]> => {
  const pages: P[] = [];
  // let: Cursor der nächsten Seite. Eine Schleife hält je Seite keinen Aufruf offen und lässt
  // den Stack nicht wachsen, eine Rekursion bräuchte dafür eine Kette von Promises.
  let from = cursor;
  for (;;) {
    const { page, next } = await load(from);
    pages.push(page);
    if (next === undefined) return pages;
    from = next;
  }
};

/**
 * Eine Reihe für Arbeiten, die sich nicht überschneiden dürfen: Jede beginnt nach der vorigen, auch
 * wenn die scheiterte; ihr Ergebnis oder Fehler geht nur an ihren Aufrufer.
 */
export const oneByOne = () => {
  // let: Die zuletzt angestoßene Arbeit, hinter der sich die nächste anstellt.
  let last: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const run = last.then(work);
    last = run.catch(() => undefined);
    return run;
  };
};
