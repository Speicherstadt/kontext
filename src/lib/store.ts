/**
 * Zustand außerhalb von React, den mehrere Komponenten lesen. `createStore` hält einen Wert im
 * Arbeitsspeicher; `createListeners` ist für Werte, die anderswo liegen (localStorage, eine Map).
 */
import { useSyncExternalStore } from "react";

export const createListeners = () => {
  const listeners = new Set<() => void>();
  return {
    /** Gibt das Abmelden zurück. */
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    notify: () => {
      for (const listener of listeners) listener();
    },
  };
};

export type Store<T> = {
  /** Der Wert, außerhalb von React; bis zum nächsten `set` immer derselbe. */
  get: () => T;
  /** Benachrichtigt immer, auch beim selben Wert. */
  set: (value: T) => void;
  subscribe: (listener: () => void) => () => void;
  use: () => T;
};

export const createStore = <T>(initial: T): Store<T> => {
  const { subscribe, notify } = createListeners();
  // let: Zustand des Stores über alle Aufrufe; set ersetzt ihn als Ganzes, damit React die
  // Änderung sieht.
  let current = initial;
  const get = () => current;
  const set = (value: T) => {
    current = value;
    notify();
  };
  return { get, set, subscribe, use: () => useSyncExternalStore(subscribe, get) };
};
