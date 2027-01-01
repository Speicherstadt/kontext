import { useEffect, useRef } from "react";

/**
 * Jede schwebende Ebene von Radix (Menü, Untermenü, Popover) steckt in diesem Rahmen. Ein Druck
 * darin ist kein Druck daneben: auch nicht in einem Untermenü, das in einem eigenen Portal neben
 * seinem Menü hängt.
 */
const LAYER = "[data-radix-popper-content-wrapper]";

/**
 * Eine Ebene, die ihr Schließen auf den Klick verschoben hat (der Dialog unter dem Popover nach
 * einem Tipp auf seine Fläche), wartet sonst weiter auf ihn, und der nächste Klick ohne Zeiger
 * (Enter auf „Speichern“) schlösse sie. Ein Klick, der am Wurzelelement hängen bleibt, zählt für
 * Radix als abgefangen: Die Ebene räumt auf, ohne zu schließen. Die App darunter sieht ihn nicht.
 */
const settle = () => {
  const root = document.documentElement;
  const stop = (event: Event) => event.stopPropagation();
  root.addEventListener("click", stop, { once: true });
  root.dispatchEvent(new MouseEvent("click", { bubbles: true }));
};

/**
 * Solange ein Menü oder Popover offen ist, schließt ein Klick oder Tipp daneben es nur, wie bei
 * einem modalen: Die Mail unter dem Finger öffnet nicht. Den Klick nach einem Druck außerhalb
 * jeder schwebenden Ebene verwirft dies hier, bevor die Seite ihn sieht. Ein Druck ohne Klick (ein
 * Wischen) lässt nichts zurück: Der nächste Druck oder die nächste Taste räumt auf.
 *
 * Radix schließt ein Menü mit der Maus schon beim Drücken, ein Popover erst beim Klick, und nur,
 * wenn der Klick bis zum Dokument kommt (react-dismissable-layer, `deferPointerDownOutside`). Den
 * verworfenen Klick sieht es nicht; `onClose` schließt das Popover dann selbst. Ab
 * react-dismissable-layer 1.3 wartet beim Tippen auch ein Menü auf den Klick; ihm reicht der aus
 * `settle`.
 */
export const OnlyClose = ({ onClose }: { onClose?: () => void }) => {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const drop = (event: MouseEvent) => {
      clear();
      // Gedrückt auf einem Menüknopf, losgelassen auf dessen Eintrag: Radix wählt ihn mit einem
      // Klick darauf (react-menu, MenuItem `onPointerUp`). Der wirkt.
      if (event.target instanceof Element && event.target.closest(LAYER)) return;
      event.preventDefault();
      event.stopPropagation();
      close.current?.();
      settle();
    };
    const clear = () => {
      window.removeEventListener("click", drop, true);
      window.removeEventListener("pointerdown", clear, true);
      window.removeEventListener("pointercancel", clear, true);
      window.removeEventListener("keydown", clear, true);
    };
    const press = (event: PointerEvent) => {
      if (event.button > 0) return; // ein Rechtsklick auf die nächste Zeile öffnet deren Menü
      if (event.target instanceof Element && event.target.closest(LAYER)) return;
      clear();
      // Während dieser Druck läuft angemeldet, warten die Listener auf das, was danach kommt.
      window.addEventListener("click", drop, true);
      window.addEventListener("pointerdown", clear, true);
      window.addEventListener("pointercancel", clear, true);
      window.addEventListener("keydown", clear, true);
    };
    window.addEventListener("pointerdown", press, true);
    // Das Menü geht mit dem Druck; was der Druck angelegt hat, bleibt bis zu seinem Klick.
    return () => window.removeEventListener("pointerdown", press, true);
  }, []);
  return null;
};
