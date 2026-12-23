/**
 * Die Breite der Mailliste, je Gerät gemerkt, und der Griff an ihrem rechten Rand. Auch die
 * Startansicht (shell/start-screen.tsx) nimmt sie, damit beim Laden nichts springt.
 */
import { type CSSProperties, type PointerEvent, type RefObject, useRef } from "react";
import {
  clampListWidth,
  LIST_MAX,
  LIST_MIN,
  listWidthForKey,
  readListWidth,
} from "@/lib/list-width";
import { storedValue } from "@/lib/stored-value";
import { m } from "@/paraglide/messages";

const chosen = storedValue<number | null>("kontext.mail.listWidth", {
  parse: readListWidth,
  format: (width) => (width === null ? null : String(width)),
});

/**
 * Ohne Wahl 320 px, ab `xl` bis 408 px: So stehen alle Aktionen der Auswahl nebeneinander. Die
 * Ansicht daneben behält mindestens 360 px, ab `xl` 608 px, denn so viel braucht die Fußzeile beim
 * Schreiben, damit „Später senden“ nicht abgeschnitten ist (mail/composer-actions.tsx).
 */
const COLUMN =
  "relative h-full w-full shrink-0 flex-col border-border md:w-[var(--list-width,320px)] md:max-w-[calc(100%-360px)] md:border-r lg:max-w-[calc(100%-360px-var(--spacing-sidebar))] xl:w-[var(--list-width,408px)] xl:max-w-[calc(100%-608px-var(--spacing-sidebar))]";

export const useListColumn = () => {
  const width = chosen.use();
  const style = width === null ? undefined : ({ "--list-width": `${width}px` } as CSSProperties);
  return { className: COLUMN, style };
};

/** Ziehen oder Pfeiltasten ändern die Breite, ein Doppelklick stellt den Standard wieder her. */
export const ListResizer = ({
  column,
  width,
}: {
  column: RefObject<HTMLElement | null>;
  /** Die gemessene Breite der Spalte. */
  width: number;
}) => {
  /** Abstand des Zeigers zum Rand beim Drücken, damit die Liste nicht springt. */
  const grip = useRef<number | null>(null);
  const edge = () => column.current?.getBoundingClientRect();
  const release = () => {
    grip.current = null;
  };
  const drag = (event: PointerEvent) => {
    const box = edge();
    if (grip.current === null || !box) return;
    chosen.set(clampListWidth(event.clientX - grip.current - box.left));
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: ein <hr> lässt sich nicht ziehen
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={m.mail_list_width()}
      aria-valuenow={Math.round(width)}
      aria-valuemin={LIST_MIN}
      aria-valuemax={LIST_MAX}
      // Sonst markiert das Ziehen Text, und das nächste zieht die Markierung statt des Rands.
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        const box = edge();
        if (event.button !== 0 || !box) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        grip.current = event.clientX - box.right;
      }}
      onPointerMove={drag}
      onPointerUp={release}
      onPointerCancel={release}
      onDoubleClick={() => chosen.set(null)}
      onKeyDown={(event) => {
        // Frisch gemessen: Eine gehaltene Taste kommt schneller, als `width` nachzieht.
        const next = listWidthForKey(event.key, edge()?.width ?? width);
        if (next === undefined) return;
        event.preventDefault();
        chosen.set(next);
      }}
      className="absolute inset-y-0 -right-1.5 z-10 hidden w-2 cursor-col-resize touch-none select-none hover:bg-border active:bg-border md:block"
    />
  );
};
