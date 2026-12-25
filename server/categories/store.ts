/** The categories per account in Kontext's SQLite; an account without its own list gets the defaults. */
import { eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import * as schema from "../db/schema";
import { type Category, categoriesSchema, DEFAULT_CATEGORIES } from "./categories";

export type CategoryStore = {
  list: (accountIds: string[]) => Promise<Record<string, Category[]>>;
  /**
   * Wendet `change` auf den aktuellen Stand an und speichert das Ergebnis, in einem Schritt: Was
   * andere gleichzeitig ändern, geht nicht verloren. Gibt `change` null, bleibt alles, wie es ist.
   */
  update: (
    accountId: string,
    change: (current: Category[]) => Category[] | null,
  ) => Promise<Category[] | null>;
};

/** Eine gespeicherte Liste, auch eine zu lange aus einem früheren Umzug; Unlesbares: die Vorgaben. */
export const storedCategories = (value: string): Category[] => {
  try {
    const parsed = categoriesSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : DEFAULT_CATEGORIES;
  } catch {
    return DEFAULT_CATEGORIES;
  }
};

export const createCategoryStore = (db: Db): CategoryStore => ({
  list: async (accountIds) => {
    if (!accountIds.length) return {};
    const rows = await db
      .select()
      .from(schema.mailCategories)
      .where(inArray(schema.mailCategories.accountId, accountIds));
    const stored = new Map(rows.map((row) => [row.accountId, storedCategories(row.categories)]));
    return Object.fromEntries(accountIds.map((id) => [id, stored.get(id) ?? DEFAULT_CATEGORIES]));
  },
  // bun:sqlite führt eine Transaktion synchron aus, darum .get() und .run().
  update: async (accountId, change) =>
    db.transaction((tx) => {
      const { mailCategories } = schema;
      const stored = tx
        .select()
        .from(mailCategories)
        .where(eq(mailCategories.accountId, accountId))
        .get();
      const next = change(stored ? storedCategories(stored.categories) : DEFAULT_CATEGORIES);
      if (!next) return null;
      const row = { accountId, categories: JSON.stringify(next), updatedAt: new Date() };
      tx.insert(mailCategories)
        .values(row)
        .onConflictDoUpdate({ target: mailCategories.accountId, set: row })
        .run();
      return next;
    }),
});
