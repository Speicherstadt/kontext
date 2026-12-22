/**
 * Ein Wert je Gerät, im Browser gespeichert (localStorage): einmal beim Anlegen gelesen und dann im
 * Arbeitsspeicher gehalten. Verweigert der Browser den Speicher (private Fenster), gilt eine Wahl
 * bis zum Neuladen. `storedChoice` liest dagegen bei jedem Zugriff und fällt dann auf den Standard.
 */
import { useSyncExternalStore } from "react";
import { createStore, type Store } from "./store";

type Format<T> = {
  /** `null`: nichts gespeichert, ergibt den Standard; darf für Unlesbares werfen. */
  parse: (raw: string | null) => T;
  /** `null` löscht den Eintrag. */
  format: (value: T) => string | null;
};

export const storedValue = <T>(key: string, { parse, format }: Format<T>): Store<T> => {
  const fallback = parse(null);
  const read = (): T => {
    try {
      return parse(window.localStorage.getItem(key));
    } catch {
      return fallback;
    }
  };
  const store = createStore(read());
  const set = (value: T) => {
    const raw = format(value);
    try {
      if (raw === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, raw);
    } catch {
      // Ohne Speicher bleibt die Wahl nur bis zum Neuladen.
    }
    store.set(value);
  };
  const use = () => useSyncExternalStore(store.subscribe, store.get, () => fallback);
  return { ...store, set, use };
};
