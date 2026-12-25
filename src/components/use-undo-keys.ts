/**
 * `z` und Strg+Z (Cmd+Z) außerhalb von Textfeldern: nimmt zurück, was eine Meldung gerade anbietet
 * (ui/toast.tsx). In einem Textfeld bleiben sie dem Feld, ein offener Dialog, ein Menü oder eine
 * Auswahlliste hat die Tastatur für sich.
 */
import { useEffect } from "react";
import { dialogOpen, isTyping, listOpen, menuOpen } from "@/lib/shortcuts";

/** Darin lässt sich nichts tippen, also auch nichts anderes zurücknehmen. */
const isToggle = (target: EventTarget | null) =>
  target instanceof HTMLInputElement && ["checkbox", "radio", "range"].includes(target.type);

/** Eine Auswahl (ui/select.tsx) springt auch geschlossen beim Tippen zum passenden Eintrag. */
const jumpsByLetter = (event: KeyboardEvent) =>
  !event.ctrlKey &&
  !event.metaKey &&
  event.target instanceof HTMLElement &&
  event.target.getAttribute("role") === "combobox";

const isUndoKey = (event: KeyboardEvent) =>
  event.key.toLowerCase() === "z" && !event.altKey && !event.shiftKey;

/** `takeBack` sagt, ob es etwas zurückzunehmen gab; sonst bleibt die Taste dem Browser. */
export const useUndoKeys = (takeBack: () => boolean) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isUndoKey(event) || event.defaultPrevented) return;
      if (isTyping(event.target) && !isToggle(event.target)) return;
      if (jumpsByLetter(event)) return;
      if (dialogOpen() || menuOpen() || listOpen()) return;
      // Gehalten nimmt es nur eine Aktion zurück, nicht alle, die gerade angeboten werden.
      if (event.repeat || takeBack()) event.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [takeBack]);
};
