/** Der Speicher der Kategorien im Arbeitsspeicher, für Tests; sonst wie der in SQLite (store.ts). */
import { type Category, DEFAULT_CATEGORIES } from "./categories";
import type { CategoryStore } from "./store";

export const memoryCategoryStore = (saved: Record<string, Category[]> = {}) => {
  const store: CategoryStore = {
    list: async (ids) => Object.fromEntries(ids.map((id) => [id, saved[id] ?? DEFAULT_CATEGORIES])),
    update: async (id, change) => {
      const next = change(saved[id] ?? DEFAULT_CATEGORIES);
      if (next) saved[id] = next;
      return next;
    },
  };
  return { saved, store };
};
