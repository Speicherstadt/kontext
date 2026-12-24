/**
 * „Rückgängig“ für die ganze App: Die Meldung bietet es 8 s an, und `z` (oder Strg+Z / Cmd+Z
 * außerhalb von Textfeldern) nimmt die letzte Aktion zurück, in Mail wie im Kalender.
 */
import { useEffect } from "react";
import { useToast } from "@/components/ui/toast";
import { useShortcuts } from "@/components/use-shortcuts";
import { dialogOpen, isTyping } from "@/lib/shortcuts";
import { createUndoSlot } from "@/lib/undo-move";
import { m } from "@/paraglide/messages";

type Undo = () => unknown;

/** So lange steht die Meldung mit „Rückgängig“; so lange wartet auch, was erst danach geschieht. */
export const UNDO_MS = 8000;

/** One for the app: the notice and the shortcut may sit in different parts of the page. */
const lastUndo = createUndoSlot<Undo>();

type Toast = ReturnType<typeof useToast>;

const perform = async (toast: Toast, undo: Undo) => {
  try {
    await undo();
  } catch (error) {
    toast.show(m.common_error({ message: (error as Error).message }), "error");
  }
};

/** Nach der Aktion selbst, nicht mehr zurückzunehmen: `z` fasst sie nicht mehr an. */
export const forgetUndo = (undo: Undo) => lastUndo.drop(undo);

/** Sagt `text` und bietet `undo` an. */
export const useUndoNotice = () => {
  const toast = useToast();
  return (text: string, undo: Undo) => {
    lastUndo.set(undo);
    toast.show(text, "info", {
      duration: UNDO_MS,
      action: {
        label: m.mail_undo(),
        run: () => {
          lastUndo.drop(undo);
          void perform(toast, undo);
        },
      },
    });
  };
};

const takeBackLast = (toast: Toast) => {
  const undo = lastUndo.take();
  if (undo) void perform(toast, undo);
};

/** `z`, Ctrl+Z and Cmd+Z: the last action back, while the mail list or the calendar is shown. */
export const useUndoShortcut = () => {
  const toast = useToast();
  useShortcuts({ z: () => takeBackLast(toast) });
  // Ctrl/Cmd+Z stays the text fields' own undo; single-key shortcuts skip modifier keys.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "z" || event.defaultPrevented || isTyping(event.target))
        return;
      if (dialogOpen()) return;
      event.preventDefault();
      takeBackLast(toast);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [toast]);
};
