// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Db } from "../db";
import * as schema from "../db/schema";
import { createTaskStore } from "./store";

/**
 * Gerade so viel Drizzle, wie neue Spalten brauchen: die Aufgaben außerhalb der Spalten, die letzte
 * Stelle in „open“ und was danach geschrieben wird, in seiner Reihenfolge.
 */
const fakeDb = (outside: string[], last: number | null) => {
  const written: Record<string, unknown>[] = [];
  const db = {
    select: (fields?: Record<string, unknown>) => ({
      from: () => ({
        where: async () =>
          fields && "last" in fields ? [{ last }] : outside.map((id) => ({ id })),
      }),
    }),
    insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          written.push(values);
        },
      }),
    }),
  };
  return { db: db as unknown as Db, written };
};

describe("the task store in SQLite", () => {
  it("moves tasks of a column that went to the end of open, one after the other", async () => {
    const { db, written } = fakeDb(["a", "b", "c"], 4);
    await createTaskStore(db).setColumns({ accountId: "jonas", projectId: null }, [
      { id: "open", name: "" },
    ]);
    expect(written.map(({ status, position }) => [status, position])).toEqual([
      ["open", 5],
      ["open", 6],
      ["open", 7],
    ]);
  });

  it("starts at the first place when open is empty", async () => {
    const { db, written } = fakeDb(["a", "b"], null);
    await createTaskStore(db).setColumns({ accountId: "jonas", projectId: null }, [
      { id: "open", name: "" },
    ]);
    expect(written.map(({ position }) => position)).toEqual([1, 2]);
  });

  it("gives each task its own links, in their order", async () => {
    const at = new Date("2026-10-30T08:00:00Z");
    const task = (id: string) => ({ id, checklist: "[]", createdAt: at, updatedAt: at });
    const link = (taskId: string, ref: string) => ({ taskId, kind: "mail", ref });
    const rows = new Map<unknown, object[]>([
      [schema.tasks, [task("t1"), task("t2"), task("t3")]],
      [schema.taskLinks, [link("t2", "a"), link("t1", "b"), link("t2", "c")]],
    ]);
    const found = (table: unknown) =>
      Object.assign(Promise.resolve(rows.get(table)), { orderBy: async () => rows.get(table) });
    const db = { select: () => ({ from: (table: unknown) => ({ where: () => found(table) }) }) };
    const due = await createTaskStore(db as unknown as Db).dueReminders(at);
    expect(due.map(({ id, links }) => [id, links.map(({ ref }) => ref)])).toEqual([
      ["t1", ["b"]],
      ["t2", ["a", "c"]],
      ["t3", []],
    ]);
  });
});
