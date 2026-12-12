/**
 * Schritte nacheinander, deren Zahl erst die Daten ergeben: eine Liste falten, bei der jeder
 * Schritt auf den vorigen wartet, und Seite um Seite lesen, bis keine mehr folgt. Der Zustand
 * wandert als Wert von Schritt zu Schritt, statt in einer Variablen daneben zu stehen.
 */

/**
 * So viele Schritte stehen höchstens zugleich bereit; darüber wüchse der Speicher mit der Liste.
 */
const BLOCK = 1000;

const foldBlock = <T, S>(
  items: readonly T[],
  start: S,
  step: (state: S, item: T) => Promise<S>,
): Promise<S> =>
  items.reduce<Promise<S>>(async (state, item) => step(await state, item), (async () => start)());

/**
 * Faltet `items` der Reihe nach über `step`. Wirft ein Schritt, laufen die folgenden nicht mehr,
 * und der Fehler kommt beim Aufrufer an. In Blöcken, weil `reduce` für jeden Eintrag sofort einen
 * wartenden Schritt anlegt: bei einem Postfach mit einer Million Mails wären das einige hundert
 * Megabyte, bevor die erste Mail gelesen ist.
 */
export const foldInTurn = <T, S>(
  items: readonly T[],
  start: S,
  step: (state: S, item: T) => Promise<S>,
): Promise<S> =>
  foldBlock(
    Array.from({ length: Math.ceil(items.length / BLOCK) }, (_, block) => block * BLOCK),
    start,
    (state, from) => foldBlock(items.slice(from, from + BLOCK), state, step),
  );

/**
 * Alle Seiten ab `cursor`: `load` liest eine Seite und sagt, wo die nächste beginnt (`next`
 * fehlt nach der letzten). Wie viele Seiten es sind, gibt ein fremder Server vor, deshalb stößt
 * jede Seite die nächste nur an, statt auf sie zu warten: kein Aufruf je Seite bleibt bis zum Ende
 * offen, der Stack wächst nicht, und die Seiten sammeln sich in einer Liste, die nicht je Seite
 * kopiert wird.
 */
export const pagesInTurn = <C, P>(
  load: (cursor: C) => Promise<{ page: P; next?: C | undefined }>,
  cursor: C,
): Promise<P[]> =>
  new Promise<P[]>((resolve, reject) => {
    const pages: P[] = [];
    const read = (from: C): void => {
      load(from)
        .then(({ page, next }) => {
          pages.push(page);
          if (next === undefined) resolve(pages);
          else read(next);
        })
        .catch(reject);
    };
    read(cursor);
  });
