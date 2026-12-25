import { measureElement, useVirtualizer } from "@tanstack/react-virtual";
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

/** The rows of a long list, rendered only where they show; near the end it asks for more. */
export const useRowsVirtualizer = (
  rows: Row[],
  scrollRef: RefObject<HTMLDivElement | null>,
  onNearEnd: () => void,
) => {
  const virtualizer = useVirtualizer({
    count: rows.length,
    // Heights follow the row, not its place: a heading above ("Wieder vorgelegt") shifts rows.
    getItemKey: (index) => (rows[index] ? rowKey(rows[index]) : index),
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 92,
    measureElement: measureShown,
    overscan: 8,
  });
  const lastIndex = virtualizer.getVirtualItems().at(-1)?.index ?? -1;
  const near = lastIndex >= rows.length - 10;
  useEffect(() => {
    if (near) onNearEnd();
  }, [near, onNearEnd]);
  return virtualizer;
};
