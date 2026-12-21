/**
 * Eine Wahl unter wenigen, je Gerät im Browser gespeichert (localStorage); ohne Speicher (private
 * Fenster, gesperrte Website-Daten) gilt der Standard.
 */
import { useSyncExternalStore } from "react";

export type StoredChoice<T extends string> = {
  /** Die Wahl, außerhalb von React. */
  read: () => T;
  set: (value: T) => void;
  use: () => T;
};

export const storedChoice = <T extends string>(
  key: string,
  values: readonly T[],
  fallback: T,
): StoredChoice<T> => {
  const listeners = new Set<() => void>();
  // Ein String ist als Snapshot stabil (useSyncExternalStore vergleicht mit Object.is).
  const read = (): T => {
    try {
      const value = window.localStorage.getItem(key);
      return values.find((candidate) => candidate === value) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const set = (value: T) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Private Fenster verweigern den Speicher; dann bleibt es beim Standard.
    }
    for (const listener of listeners) listener();
  };
  const use = (): T =>
    useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      read,
      () => fallback,
    );
  return { read, set, use };
};
