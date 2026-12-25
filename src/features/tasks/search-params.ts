/** The search parameters of the tasks route (src/routes/_app/tasks.tsx). */
import { z } from "@/lib/zod";

export const tasksSearchSchema = z.object({
  /** One of the own views; ignored while a board is open. */
  show: z.enum(["mine", "today", "upcoming", "done"]).optional().catch(undefined),
  /** The account whose board (or list) is open: the own mailbox or a shared one. */
  board: z.string().optional().catch(undefined),
  mode: z.enum(["list", "board"]).optional().catch(undefined),
  /** The open task. */
  task: z.string().optional().catch(undefined),
  /** Wonach gesucht werden soll (components/use-search-words.ts). */
  q: z.string().optional().catch(undefined),
});

export type TasksSearch = z.infer<typeof tasksSearchSchema>;
