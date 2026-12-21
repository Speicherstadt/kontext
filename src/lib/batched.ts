/**
 * Gathers the questions asked in the same moment into one call of `load`: the rows of a list page
 * each ask for themselves, and the server still gets one request. `load` answers in the order
 * asked; when it fails, every question of that call fails.
 */
export const batched = <K, V>(
  load: (keys: K[]) => Promise<V[]>,
  later: (run: () => void) => unknown = (run) => setTimeout(run, 0),
): ((key: K) => Promise<V>) => {
  type Waiting = { key: K; resolve: (value: V) => void; reject: (error: unknown) => void };
  // let: Lebt über die Aufrufe hinweg und sammelt die Fragen bis zum nächsten flush, der sie abholt.
  let waiting: Waiting[] = [];
  const flush = () => {
    const batch = waiting;
    waiting = [];
    load(batch.map(({ key }) => key)).then(
      (values) => {
        batch.forEach(({ resolve }, index) => {
          resolve(values[index]!);
        });
      },
      (error: unknown) => {
        for (const { reject } of batch) reject(error);
      },
    );
  };
  return (key) =>
    new Promise<V>((resolve, reject) => {
      if (!waiting.length) later(flush);
      waiting.push({ key, resolve, reject });
    });
};
