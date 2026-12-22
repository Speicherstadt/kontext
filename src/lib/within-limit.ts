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
