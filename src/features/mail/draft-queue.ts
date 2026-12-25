/**
 * Speichern und Löschen des Entwurfs nacheinander, in der Reihenfolge, in der sie angestoßen
 * wurden: Zwei zugleich ersetzten denselben alten Entwurf, und einer der neuen bliebe liegen.
 */
import type { RefObject } from "react";

/**
 * Hängt `work` hinten an; `last` ist immer das zuletzt Angestoßene, wer darauf wartet, wartet auf
 * alles davor. Was davor scheitert, hält `work` nicht auf.
 */
export const inTurn = (
  last: RefObject<Promise<void> | null>,
  work: () => Promise<void>,
): Promise<void> => {
  const before = last.current;
  const run = (async () => {
    await before?.catch(() => undefined);
    await work();
  })();
  const done = () => {
    if (last.current === run) last.current = null;
  };
  last.current = run;
  run.then(done, done);
  return run;
};
