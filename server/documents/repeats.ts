/**
 * Arbeit, die nach einem Fehler im Hintergrund noch einmal läuft: einige Male mit wachsendem
 * Abstand, je Schlüssel höchstens eine Reihe. Nur im Speicher; ein Neustart vergisst sie.
 */
import { sleep } from "../sleep";

/** Kurz genug für einen Neustart von Schreibzeug, lang genug für ein Update; zusammen 43 Minuten. */
export const REPEAT_AFTER_MS = [5_000, 30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000];

type Series = {
  /** Alle Abstände ablaufen, auch wenn die Arbeit gelingt. */
  whole: boolean;
  stop: AbortController;
};

export const createRepeats = (
  onError: (error: Error) => void,
  afterMs: readonly number[] = REPEAT_AFTER_MS,
) => {
  const running = new Map<string, Series>();

  const repeat = async (work: () => Promise<unknown>, { whole, stop }: Series) => {
    for (const ms of afterMs) {
      await sleep(ms, stop.signal);
      if (stop.signal.aborted) return;
      const done = await work().then(
        () => true,
        (error: Error) => {
          onError(error);
          return false;
        },
      );
      if (done && !whole) return;
    }
  };

  /**
   * Führt `work` jetzt aus, mit Ergebnis oder Fehler beim Aufrufer, und wiederholt es danach, wenn
   * es scheitert oder `whole` gilt. Eine laufende Reihe des Schlüssels endet dafür; war sie `whole`,
   * ist es die neue auch.
   */
  return async <T>(key: string, work: () => Promise<T>, whole = false): Promise<T> => {
    const before = running.get(key);
    before?.stop.abort();
    const series = { whole: whole || Boolean(before?.whole), stop: new AbortController() };
    running.set(key, series);
    const finish = () => {
      if (running.get(key) === series) running.delete(key);
    };
    const start = () => void repeat(work, series).finally(finish);
    try {
      const result = await work();
      if (series.whole) start();
      else finish();
      return result;
    } catch (error) {
      start();
      throw error;
    }
  };
};
