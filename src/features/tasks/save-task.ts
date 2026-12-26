/** Eine Aufgabe ändern oder abhaken, im Fenster wie im Menü: sofort gespeichert, ein Fehler als Meldung. */
import { useToast } from "@/components/ui/toast";
import type { Task } from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import type { TaskPatch } from "../../../server/model/tasks";
import { useTaskActions } from "./queries";

const failure = (error: unknown) => m.common_error({ message: (error as Error).message });

export const useSaveTask = (id: string) => {
  const actions = useTaskActions();
  const toast = useToast();
  return async (patch: TaskPatch) => {
    try {
      await actions.update(id, patch);
    } catch (error) {
      toast.show(failure(error), "error");
    }
  };
};

/**
 * Eine Aufgabe abhaken, am Ring des Kalenders wie im Menü: gespeichert, dann eine Meldung mit
 * „Rückgängig“, das den Status von vorher zurückschreibt (auch eine eigene Spalte des Boards).
 * Die Meldung gehört dem Hook, nicht der Zeile: Das Menü ist nach dem Klick zu, die Aufgabe je
 * nach Ansicht weg, „Rückgängig“ muss trotzdem wirken. Ein Fehler, beim Abhaken wie beim
 * Zurücksetzen, kommt als Meldung.
 */
export const useCompleteTask = () => {
  const actions = useTaskActions();
  const toast = useToast();
  return async (task: Pick<Task, "id" | "title" | "status">) => {
    try {
      await actions.update(task.id, { status: "done" });
    } catch (error) {
      toast.show(failure(error), "error");
      return;
    }
    toast.show(m.calendar_task_done({ title: task.title }), "info", {
      // `undo` statt `action`: so gelten `z` und Strg+Z, und ein Fehler beim Zurücksetzen kommt
      // als Meldung (ui/toast.tsx, #682).
      undo: () => actions.update(task.id, { status: task.status }),
    });
  };
};
