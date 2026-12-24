/**
 * Bilder werden nebenher verkleinert. Wer die Signatur speichert oder in den Editor wechselt, wartet
 * darauf: Sonst fehlte dort, was gerade erst eingefügt wurde.
 */
import { useRef } from "react";

export type Track = <T>(task: Promise<T>) => Promise<T>;

export const usePending = () => {
  const running = useRef(new Set<Promise<unknown>>());
  const track: Track = (task) => {
    running.current.add(task);
    const done = () => running.current.delete(task);
    void task.then(done, done);
    return task;
  };
  const settled = async (): Promise<void> => {
    while (running.current.size) await Promise.allSettled(running.current);
  };
  return { track, settled };
};
