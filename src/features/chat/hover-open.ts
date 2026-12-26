/**
 * Emojis that open while the mouse rests on their button and close once it has left both, so
 * reacting takes one click. Opened that way they are only passing: they take no focus (one may be
 * writing) and swallow no click beside them. A click on the button keeps them open. Touch and
 * keyboard open them with the button alone.
 */
import { type PointerEvent, useEffect, useRef, useState } from "react";
import type { ShownEmojis } from "./reactions";

/** Long enough that crossing the button on the way elsewhere opens nothing. */
const OPEN_AFTER = 150;
/** Long enough for the way from the button to the emojis, also past a corner. */
const CLOSE_AFTER = 300;

export const useHoverOpen = (shown: ShownEmojis, onShown: (shown: ShownEmojis) => void) => {
  const [byHover, setByHover] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stop = () => clearTimeout(timer.current);
  const later = (wait: number, run: () => void) => {
    stop();
    timer.current = setTimeout(run, wait);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const passing = byHover && shown === "quick";
  const onPointerLeave = () => {
    stop();
    if (passing) later(CLOSE_AFTER, () => onShown(null));
  };
  return {
    passing,
    trigger: {
      onPointerEnter: (event: PointerEvent) => {
        stop();
        if (shown || event.pointerType !== "mouse" || event.buttons) return;
        later(OPEN_AFTER, () => {
          setByHover(true);
          onShown("quick");
        });
      },
      onPointerLeave,
      onClick: (event: { preventDefault: () => void }) => {
        stop();
        // Prevented, the popover's own button doesn't close what is open.
        if (passing) event.preventDefault();
        setByHover(false);
      },
    },
    content: { onPointerEnter: stop, onPointerLeave },
  };
};

export type HoverOpen = ReturnType<typeof useHoverOpen>;
