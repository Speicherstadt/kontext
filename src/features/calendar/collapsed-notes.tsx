/**
 * Long notes folded after a few lines, so what follows them stays in reach: in the details the
 * buttons to edit and delete, on a phone without scrolling through a whole Teams invitation (#583).
 * One tap shows them whole; focus moving into them (Tab to a link) unfolds them too, so a focused
 * link is never hidden. Short notes look as before.
 */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { m } from "@/paraglide/messages";

/** Folded height, about seven lines of the details' text. */
const FOLDED = 160;
/** Folded only when that hides a good part of them, not for a line or two more. */
const FOLD_ABOVE = 240;

export const isLongNotes = (height: number) => height > FOLD_ABOVE;

/** Whether the content is long, measured again whenever it changes size (a frame that fits). */
const useLong = () => {
  const content = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  useEffect(() => {
    const element = content.current;
    if (!element) return;
    const measure = () => setLong(isLongNotes(element.scrollHeight));
    measure();
    const observer = new ResizeObserver(measure);
    for (const child of element.children) observer.observe(child);
    return () => observer.disconnect();
  }, []);
  return [content, long] as const;
};

export const CollapsedNotes = ({ children }: { children: ReactNode }) => {
  const id = useId();
  const [content, long] = useLong();
  const [open, setOpen] = useState(false);
  const folded = long && !open;
  useEffect(() => {
    const element = content.current;
    if (!element) return;
    const unfold = () => setOpen(true);
    // Tab into the frame of notes in HTML fires no focusin here, only a blur of the window, after
    // which the frame is the active element.
    const unfoldForFrame = () => {
      if (element.contains(document.activeElement)) unfold();
    };
    element.addEventListener("focusin", unfold);
    window.addEventListener("blur", unfoldForFrame);
    return () => {
      element.removeEventListener("focusin", unfold);
      window.removeEventListener("blur", unfoldForFrame);
    };
  }, [content]);
  return (
    <div className="flex flex-col items-start gap-1">
      <div
        id={id}
        ref={content}
        // Clipped only while folded: unfolded or short, the focus ring of a link stays whole.
        className={folded ? "relative w-full overflow-hidden" : "relative w-full"}
        style={folded ? { maxHeight: FOLDED } : undefined}
      >
        {children}
        {folded ? (
          // A fade of its own, not a mask: a mask would hide the fixed status line of the links too.
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
            style={{ background: "linear-gradient(to bottom, transparent, var(--bg))" }}
          />
        ) : null}
      </div>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="rounded text-[13px] text-accent hover:underline"
        >
          {open ? m.calendar_notes_less() : m.calendar_notes_more()}
        </button>
      ) : null}
    </div>
  );
};
