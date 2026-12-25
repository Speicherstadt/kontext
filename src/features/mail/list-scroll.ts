/**
 * Was die Mail-Liste scrollt (list-frame.tsx): am Desktop nur die Zeilen, am Handy der ganze Rahmen
 * samt Kopf, damit die Mails die Höhe bekommen (#604).
 */
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { useMediaQuery } from "@/components/use-media-query";
import type { Row } from "./list-frame";
import { useRowsVirtualizer } from "./use-rows-virtualizer";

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
const useStartAtTop = (frame: RefObject<HTMLElement | null>, listKey: string, phone: boolean) => {
  const shown = useRef(listKey);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element || !phone) return;
    const check = () => {
      if (element.offsetHeight === 0 || shown.current === listKey) return;
      shown.current = listKey;
      element.scrollTo(0, 0);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [frame, listKey, phone]);
};

/**
 * Die Zeilen im Bereich, der gerade scrollt. `listKey` nennt die Liste: Eine andere beginnt am Handy
 * oben, sonst fehlte ihr Titel im Bild.
 */
export const useListScroll = (
  rows: Row[],
  listRef: RefObject<HTMLDivElement | null>,
  onNearEnd: () => void,
  listKey: string,
) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // In rem wie `md` von Tailwind: Bei größerer Schrift im Browser hielte sich die Liste sonst in einem
  // schmalen Fenster für den Desktop, und alle Zeilen würden gezeichnet und nachgeladen.
  const phone = useMediaQuery("(width < 48rem)");
  const virtualizer = useRowsVirtualizer(
    rows,
    phone ? frameRef : listRef,
    useOffset(contentRef, listRef, phone),
    onNearEnd,
  );
  useStartAtTop(frameRef, listKey, phone);
  return { frameRef, contentRef, virtualizer };
};
