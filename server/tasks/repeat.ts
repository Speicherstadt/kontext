/** Erledigt und wiederkehrend, gleich ob in der App oder über CalDAV. */
import { nextOccurrence, type Task } from "../model/tasks";
import type { TaskStore } from "./store";

/**
 * Was am Ende gespeichert ist: Eben erledigt und wiederkehrend, ist die nächste gleich da, und
 * diese kehrt nicht wieder.
 */
export const repeated = async (
  store: TaskStore,
  today: string,
  updated: Task | null,
  before: Task["status"],
  me: string,
): Promise<Task | null> => {
  if (updated?.status !== "done" || before === "done" || !updated.repeat) return updated;
  const next = nextOccurrence(updated, today);
  if (next) await store.create(next, updated.createdBy);
  return store.update(updated.id, { repeat: null }, me);
};
