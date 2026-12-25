import { measureElement, observeElementOffset, useVirtualizer } from "@tanstack/react-virtual";
import { type RefObject, useEffect } from "react";
import type { Row } from "./list-frame";

export const rowKey = (row: Row) => `${row.account?.id ?? ""}/${row.email.id}/${row.section ?? ""}`;

/**
 * A row's height, kept while the list is hidden: on the phone an open mail hides the list
 * (display: none, mail-layout.tsx), and every row then measures 0. Taken as is, the virtualizer
 * shifted the scroll position for the rows above (virtual-core resizeItem), and again when they
 * measured their height back; the list stood elsewhere after the mail. No row is ever 0 high.
 */
const measureShown: typeof measureElement = (element, entry, instance) => {
  const size = measureElement(element, entry, instance);
  if (size > 0) return size;
  const index = instance.indexFromElement(element);
  return (
    instance.itemSizeCache.get(instance.options.getItemKey(index)) ??
    instance.options.estimateSize(index)
  );
};

/**
 * Die Stelle der Liste, ohne sie zu lesen, solange eine offene Mail die Liste verdeckt: Dann ist
 * `scrollTop` 0. Meldet der Browser das Ende des Scrollens erst nach dem Öffnen, zeigte die Liste
 * nach „Zurück“ sonst die Zeilen vom Anfang, weit über der Stelle, an der sie steht: leer.
 */
const observeShownOffset: typeof observeElementOffset = (instance, onOffset) =>
  observeElementOffset(instance, (offset, scrolling) => {
    const hidden = instance.scrollElement?.clientHeight === 0;
    onOffset(hidden ? (instance.scrollOffset ?? offset) : offset, scrolling && !hidden);
  });

/**
 * The rows of a long list, rendered only where they show; near the end it asks for more.
 * `scrollMargin`: wie weit unter dem Anfang des scrollenden Bereichs sie beginnen (list-scroll.ts).
 */
export const useRowsVirtualizer = (
  rows: Row[],
  scrollRef: RefObject<HTMLDivElement | null>,
  scrollMargin: number,
  onNearEnd: () => void,
) => {
  const virtualizer = useVirtualizer({
    count: rows.length,
    // Heights follow the row, not its place: a heading above ("Wieder vorgelegt") shifts rows.
    getItemKey: (index) => (rows[index] ? rowKey(rows[index]) : index),
    getScrollElement: () => scrollRef.current,
    scrollMargin,
    estimateSize: () => 92,
    measureElement: measureShown,
    observeElementOffset: observeShownOffset,
    overscan: 8,
  });
  const lastIndex = virtualizer.getVirtualItems().at(-1)?.index ?? -1;
  const near = lastIndex >= rows.length - 10;
  useEffect(() => {
    if (near) onNearEnd();
  }, [near, onNearEnd]);
  return virtualizer;
};
