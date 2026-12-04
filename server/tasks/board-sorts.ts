/**
 * How each board orders its columns, in Kontext's SQLite: an account's own board in task_boards,
 * a project in task_projects. Apart from the store so that store.ts stays readable.
 */
import { eq, inArray } from "drizzle-orm";
import type { Db } from "../db";
import * as schema from "../db/schema";
import { type BoardSort, boardSortSchema, DEFAULT_COLUMNS } from "../model/tasks";
import type { TaskStore } from "./store";

/** A stored value as a sort; null or anything unknown is "manual". */
const sortOf = (value: string | null | undefined): BoardSort =>
  boardSortSchema.safeParse(value).data ?? "manual";

export const createBoardSorts = (db: Db): Pick<TaskStore, "sorts" | "setSort"> => ({
  sorts: async (keys) => {
    const [boards, projects] = keys.length
      ? await Promise.all([
          db.select().from(schema.taskBoards).where(inArray(schema.taskBoards.accountId, keys)),
          db.select().from(schema.taskProjects).where(inArray(schema.taskProjects.id, keys)),
        ])
      : [[], []];
    const own = new Map<string, string | null>([
      ...boards.map((row) => [row.accountId, row.sort] as const),
      ...projects.map((row) => [row.id, row.sort] as const),
    ]);
    return Object.fromEntries(keys.map((key) => [key, sortOf(own.get(key))]));
  },
  setSort: async (board, sort) => {
    const updatedAt = new Date();
    if (board.projectId) {
      await db
        .update(schema.taskProjects)
        .set({ sort, updatedAt })
        .where(eq(schema.taskProjects.id, board.projectId));
      return;
    }
    // Without a row the board has the built-in columns; they are kept as they are.
    await db
      .insert(schema.taskBoards)
      .values({
        accountId: board.accountId,
        columns: JSON.stringify(DEFAULT_COLUMNS),
        sort,
        updatedAt,
      })
      .onConflictDoUpdate({ target: schema.taskBoards.accountId, set: { sort, updatedAt } });
  },
});
