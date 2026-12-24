/** Registers single-key shortcuts while the component is shown (see src/lib/shortcuts.ts). */
import { useEffect, useRef } from "react";
import { dialogOpen, isTyping, shortcutKey } from "@/lib/shortcuts";

type Options = {
  /**
   * The keys work with the focus on a checkbox, too: a closed context menu leaves it on the row's
   * (context-menu.tsx). Not for keys that act on the open mail: beside a ticked one they would
   * seem to mean that.
   */
  onCheckbox?: boolean;
};

const isCheckbox = (target: EventTarget | null) =>
  target instanceof HTMLInputElement && target.type === "checkbox";

export const useShortcuts = (
  handlers: Record<string, (() => void) | undefined>,
  { onCheckbox = false }: Options = {},
): void => {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = shortcutKey(event);
      if (!key || event.defaultPrevented) return;
      if (isTyping(event.target) && !(onCheckbox && isCheckbox(event.target))) return;
      // An open dialog has the keyboard; Escape there closes the dialog.
      if (dialogOpen()) return;
      const handler = latest.current[key];
      if (!handler) return;
      event.preventDefault();
      handler();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onCheckbox]);
};
