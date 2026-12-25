/**
 * Was die Mail-Liste scrollt (list-frame.tsx): am Desktop nur die Zeilen, am Handy der ganze Rahmen
 * samt Kopf, damit die Mails die Höhe bekommen (#604).
 */
import { measureElement, useVirtualizer } from "@tanstack/react-virtual";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMediaQuery } from "@/components/use-media-query";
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
 * Wie weit unter dem Anfang des Rahmens die Zeilen beginnen: am Handy um den Kopf darüber. `content`
 * wächst mit dem Kopf (Hinweis zum Installieren, Schriftgröße). Verdeckt eine offene Mail die Liste,
 * misst alles 0; dann bleibt der letzte Wert, damit die Liste danach an derselben Stelle steht.
 */
const useOffset = (
  content: RefObject<HTMLElement | null>,
  list: RefObject<HTMLElement | null>,
  phone: boolean,
) => {
  const [offset, setOffset] = useState(0);
  useLayoutEffect(() => {
    const element = content.current;
    if (!element || !phone) return;
    const measure = () => {
      if (element.offsetHeight > 0) setOffset(list.current?.offsetTop ?? 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [content, list, phone]);
  return phone ? offset : 0;
};

/**
 * The rows of a long list, rendered only where they show; near the end it asks for more. `listKey`
 * nennt die Liste: Eine andere beginnt am Handy oben, sonst fehlte ihr Titel im Bild.
 */
export const useListScroll = (rows: Row[], onNearEnd: () => void, listKey: string) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const phone = useMediaQuery("(max-width: 767px)");
  const virtualizer = useVirtualizer({
    count: rows.length,
    // Heights follow the row, not its place: a heading above ("Wieder vorgelegt") shifts rows.
    getItemKey: (index) => (rows[index] ? rowKey(rows[index]) : index),
    getScrollElement: () => (phone ? frameRef : listRef).current,
    scrollMargin: useOffset(contentRef, listRef, phone),
    estimateSize: () => 92,
    measureElement: measureShown,
    overscan: 8,
  });
  const lastIndex = virtualizer.getVirtualItems().at(-1)?.index ?? -1;
  const near = lastIndex >= rows.length - 10;
  useEffect(() => {
    if (near) onNearEnd();
  }, [near, onNearEnd]);
  // Am Desktop scrollt der Rahmen nicht, dort bewirkt es nichts.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `listKey` löst es aus
  useLayoutEffect(() => {
    frameRef.current?.scrollTo?.(0, 0);
  }, [listKey]);
  return { frameRef, contentRef, listRef, virtualizer };
};
