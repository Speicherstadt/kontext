/**
 * Wartet auf `step`, höchstens `ms`: für Schritte vor dem Abmelden oder Neuladen, die es nicht
 * aufhalten dürfen. Ein Fehler zählt als fertig.
 */
export const withinLimit = (step: () => Promise<unknown>, ms: number): Promise<void> =>
  new Promise((resolve) => {
    const limit = setTimeout(resolve, ms);
    const go = () => {
      clearTimeout(limit);
      resolve();
    };
    void (async () => step())().then(go, go);
  });

/** Das Ergebnis von `step`, oder null, wenn es nach `ms` noch nicht da ist. */
export const resultWithin = <T>(step: () => Promise<T>, ms: number): Promise<T | null> => {
  const { promise, resolve, reject } = Promise.withResolvers<T | null>();
  const limit = setTimeout(() => resolve(null), ms);
  step().then(resolve, reject);
  return promise.finally(() => clearTimeout(limit));
};
