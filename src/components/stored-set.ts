/**
 * A set of strings kept in the browser (per device), shared by every component that reads it:
 * choices that only make the app nicer to use, like hidden calendars, and that may be lost.
 */
import { useSyncExternalStore } from "react";
import { storedValue } from "@/lib/stored-value";

export type StoredSet = {
  set: (key: string, on: boolean) => void;
  useSet: () => ReadonlySet<string>;
};

const parse = (raw: string | null): ReadonlySet<string> => {
  const value = JSON.parse(raw ?? "[]");
  return new Set(Array.isArray(value) ? value.filter((v) => typeof v === "string") : []);
};

export const storedSet = (storageKey: string): StoredSet => {
  const store = storedValue(storageKey, { parse, format: (keys) => JSON.stringify([...keys]) });
  const set = (key: string, on: boolean) => {
    const next = new Set(store.get());
    if (on) next.add(key);
    else next.delete(key);
    store.set(next);
  };
  return { set, useSet: () => useSyncExternalStore(store.subscribe, store.get) };
};
