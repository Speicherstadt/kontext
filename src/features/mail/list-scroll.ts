/**
 * Was die Mail-Liste scrollt (list-frame.tsx): am Desktop nur die Zeilen, am Handy der ganze Rahmen
 * samt Kopf, damit die Mails die Höhe bekommen (#604).
 */
import {
  measureElement,
  observeElementOffset,
  useVirtualizer,
  type Virtualizer,
} from "@tanstack/react-virtual";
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
 * Beginnt oben, sobald eine andere Liste zu sehen ist als zuletzt. Eine offene Mail verdeckt die
 * Liste und kann aus einem anderen Ordner stammen (Suche über alles, Benachrichtigung): Erst wenn
 * dessen Liste wirklich erscheint, zählt der Wechsel. Wer vorher zurückgeht, steht, wo er war.
 */
const useStartAtTop = (
  frame: RefObject<HTMLElement | null>,
  virtualizer: Virtualizer<HTMLDivElement, Element>,
  listKey: string,
  phone: boolean,
) => {
  const shown = useRef(listKey);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element || !phone) return;
    const check = () => {
      if (element.offsetHeight === 0 || shown.current === listKey) return;
      shown.current = listKey;
      // Über den Virtualizer: Er kennt sonst noch die alte Stelle und zöge die Liste beim Messen der
      // neuen Zeilen dorthin zurück.
      virtualizer.scrollToOffset(0);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [frame, virtualizer, listKey, phone]);
};

/**
 * The rows of a long list, rendered only where they show; near the end it asks for more. `listKey`
 * nennt die Liste: Eine andere beginnt am Handy oben, sonst fehlte ihr Titel im Bild.
 */
export const useListScroll = (
  rows: Row[],
  { frameRef, listRef }: Record<"frameRef" | "listRef", RefObject<HTMLDivElement | null>>,
  onNearEnd: () => void,
  listKey: string,
) => {
  const contentRef = useRef<HTMLDivElement>(null);
  // In rem wie `md` von Tailwind: Bei größerer Schrift im Browser hielte sich die Liste sonst in einem
  // schmalen Fenster für den Desktop, und alle Zeilen würden gezeichnet und nachgeladen.
  const phone = useMediaQuery("(width < 48rem)");
  const virtualizer = useVirtualizer({
    count: rows.length,
    // Heights follow the row, not its place: a heading above ("Wieder vorgelegt") shifts rows.
    getItemKey: (index) => (rows[index] ? rowKey(rows[index]) : index),
    getScrollElement: () => (phone ? frameRef : listRef).current,
    scrollMargin: useOffset(contentRef, listRef, phone),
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
  useStartAtTop(frameRef, virtualizer, listKey, phone);
  return { contentRef, virtualizer };
};
