/** Registers single-key shortcuts while the component is shown (see src/lib/shortcuts.ts). */
import { createContext, useContext, useEffect, useRef } from "react";
import { dialogOpen, isTyping, shortcutKey } from "@/lib/shortcuts";

type Options = {
  /**
   * The keys work with the focus on a checkbox, too: a closed context menu leaves it on the row's
   * (context-menu.tsx). Not for keys that act on the open mail: beside a ticked one they would
   * seem to mean that. Außer Esc: Es schließt die Mail, wenn keine mehr ausgewählt ist.
   */
  onCheckbox?: boolean;
  /** After all others: Esc closes the open mail only when nothing else on the page took it. */
  last?: boolean;
};

export const isCheckbox = (target: EventTarget | null) =>
  target instanceof HTMLInputElement && target.type === "checkbox";

/**
 * Was darin steht, nimmt keine Kürzel an: die bisherige Mail, die nur noch zu sehen ist, bis die
 * nächste geladen ist. „Löschen“ träfe sonst die falsche.
 */
export const ShortcutsPaused = createContext(false);

export const useShortcuts = (
  handlers: Record<string, (() => void) | undefined>,
  { onCheckbox = false, last = false }: Options = {},
): void => {
  const latest = useRef(handlers);
  const paused = useContext(ShortcutsPaused);
  latest.current = paused ? {} : handlers;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = shortcutKey(event);
      if (!key || event.defaultPrevented) return;
      // Gehaltenes Esc tut nur einen Schritt: Menü, dann Auswahl, dann Mail.
      if (key === "esc" && event.repeat) return;
      if (isTyping(event.target) && !(onCheckbox && isCheckbox(event.target))) return;
      // An open dialog has the keyboard; Escape there closes the dialog.
      if (dialogOpen()) return;
      const handler = latest.current[key];
      if (!handler) return;
      event.preventDefault();
      handler();
    };
    // The event reaches the window after every listener of the document.
    const target: EventTarget = last ? window : document;
    const listener = (event: Event) => onKeyDown(event as KeyboardEvent);
    target.addEventListener("keydown", listener);
    return () => target.removeEventListener("keydown", listener);
  }, [onCheckbox, last]);
};
