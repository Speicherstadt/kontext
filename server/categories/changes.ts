/**
 * Was eine Person im Dialog an den Kategorien eines Postfachs geändert hat, und wie es auf den
 * aktuellen Stand kommt: Was andere inzwischen geändert haben, bleibt; ändern zwei dieselbe
 * Kategorie, gilt die letzte Änderung. Rein; für den Server, die App und die Demo.
 */
import { z } from "zod";
import { type Category, categorySchema, keywordFor, MAX_CATEGORIES } from "./categories";

/** Nur gegen übergroße Anfragen; wie viele Kategorien es werden dürfen, sagt `MAX_CATEGORIES`. */
const MAX_CHANGES = 1000;

/** `was`: Name und Farbe, von denen die Person ausging; fehlt bei einer neuen Kategorie. */
const changedCategorySchema = categorySchema.extend({
  was: categorySchema.omit({ keyword: true }).optional(),
});
export type ChangedCategory = z.infer<typeof changedCategorySchema>;

export const categoryChangesSchema = z.object({
  set: z
    .array(changedCategorySchema)
    .max(MAX_CHANGES)
    .refine((list) => new Set(list.map((c) => c.keyword)).size === list.length, "doppelt"),
  removed: z.array(z.string()).max(MAX_CHANGES),
});
export type CategoryChanges = z.infer<typeof categoryChangesSchema>;

export const CATEGORIES_FULL = `Höchstens ${MAX_CATEGORIES} Kategorien je Postfach.`;

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const setCategory = (list: Category[], { was, ...category }: ChangedCategory): Category[] => {
  const current = list.find(({ keyword }) => keyword === category.keyword);
  // Auch eine, die inzwischen jemand gelöscht hat: Die Änderung kam nach dem Löschen.
  if (!current) return [...list, category];
  // Zwei Personen haben dieselbe neu angelegt; heißt die andere anders, bekommt diese ein eigenes
  // Schlüsselwort.
  if (!was && !sameName(current.name, category.name)) {
    const taken = list.map(({ keyword }) => keyword);
    return [...list, { ...category, keyword: keywordFor(category.name, taken) }];
  }
  const next = {
    ...current,
    ...(category.name === was?.name ? {} : { name: category.name }),
    ...(category.color === was?.color ? {} : { color: category.color }),
  };
  return list.map((candidate) => (candidate === current ? next : candidate));
};

/** Die Liste nach den Änderungen, oder null, wenn eine neue Kategorie nicht mehr hineinpasst. */
export const applyCategoryChanges = (
  current: Category[],
  { set, removed }: CategoryChanges,
): Category[] | null => {
  const gone = new Set(removed);
  const next = set.reduce(
    setCategory,
    current.filter(({ keyword }) => !gone.has(keyword)),
  );
  const known = new Set(current.map(({ keyword }) => keyword));
  const grows = next.some(({ keyword }) => !known.has(keyword));
  return grows && next.length > MAX_CATEGORIES ? null : next;
};
