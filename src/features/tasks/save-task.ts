/** Eine Aufgabe ändern, im Fenster wie im Menü: sofort gespeichert, ein Fehler als Meldung. */
import { useToast } from "@/components/ui/toast";
import { m } from "@/paraglide/messages";
import type { TaskPatch } from "../../../server/model/tasks";
import { useTaskActions } from "./queries";

export const useSaveTask = (id: string) => {
  const actions = useTaskActions();
  const toast = useToast();
  return async (patch: TaskPatch) => {
    try {
      await actions.update(id, patch);
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };
};
