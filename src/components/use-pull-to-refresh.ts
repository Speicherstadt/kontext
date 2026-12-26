/**
 * Ziehen zum Aktualisieren (#783): Ein Finger, der am Anfang von `scroller` nach unten zieht, holt
 * `content` mit; weit genug losgelassen, lädt `onRefresh`. Was zählt, entscheidet src/lib/pull.ts.
 *
 * Eigene Touch-Ereignisse statt der Pointer-Ereignisse von `useSwipe`: Nur ein verhindertes
 * `touchmove` hält den Browser davon ab, selbst zu scrollen, nachzufedern oder die Seite neu zu laden.
 * React meldet `touchmove` passiv an, deshalb `addEventListener`. Der Weg geht direkt an die Elemente:
 * Über den Zustand zeichnete jeder Schritt des Fingers die ganze Liste neu.
 */
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { HOLD_PX, holdsBrowser, pullIntent, pullOffset, refreshesAt } from "@/lib/pull";

/** Kürzer blitzte das Symbol nur auf. */
const MIN_MS = 500;
/** Länger wartet die Liste nicht: Ohne Netz hielte eine Abfrage sonst an, bis es wieder da ist. */
const MAX_MS = 10_000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Elements = Record<"scroller" | "content" | "indicator", RefObject<HTMLElement | null>>;
type Drag = { x: number; y: number; pulling: boolean };

export const usePullToRefresh = (
  { scroller, content, indicator }: Elements,
  enabled: boolean,
  onRefresh: () => Promise<unknown>,
) => {
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  const place = useEffectEvent((offset: number, smooth: boolean) => {
    const list = content.current;
    const sign = indicator.current;
    if (!list || !sign) return;
    const transition = smooth ? "transform 200ms ease-out, opacity 200ms ease-out" : "";
    list.style.transition = transition;
    sign.style.transition = transition;
    // Leer statt 0: Ein `transform` hielte sonst alles fest, was darin am Fenster hängt.
    list.style.transform = offset ? `translateY(${offset}px)` : "";
    // Erst sichtbar, wenn der Inhalt ihm Platz gemacht hat; vorher läge es über den Knöpfen oben.
    sign.style.opacity = String(Math.min(1, Math.max(0, offset / HOLD_PX - 0.4) / 0.6));
    sign.style.transform = `rotate(${Math.round((offset / HOLD_PX) * 180)}deg)`;
    sign.toggleAttribute("data-ready", refreshesAt(offset));
  });

  const refresh = useEffectEvent(async () => {
    busy.current = true;
    setRefreshing(true);
    place(HOLD_PX, true);
    try {
      await Promise.all([
        Promise.race([onRefresh().catch(() => undefined), wait(MAX_MS)]),
        wait(MIN_MS),
      ]);
    } finally {
      busy.current = false;
      setRefreshing(false);
      place(0, true);
    }
  });

  useEffect(() => {
    const element = scroller.current;
    if (!element || !enabled) return;
    const drag: { current?: Drag } = {};
    const letGo = () => {
      if (drag.current?.pulling) place(0, true);
      drag.current = undefined;
    };
    const onStart = (event: TouchEvent) => {
      const [finger, second] = event.touches;
      // Ein zweiter Finger zoomt.
      if (!finger || second) return letGo();
      if (busy.current || element.scrollTop > 0) return;
      drag.current = { x: finger.clientX, y: finger.clientY, pulling: false };
    };
    const onMove = (event: TouchEvent) => {
      const from = drag.current;
      const finger = event.touches[0];
      if (!from || !finger) return;
      const dx = finger.clientX - from.x;
      const dy = finger.clientY - from.y;
      const intent = from.pulling ? "pull" : pullIntent(dx, dy);
      // Nicht mehr aufzuhalten: Der Browser scrollt schon selbst.
      if (intent === "other" || !event.cancelable) return letGo();
      if (from.pulling || holdsBrowser(dx, dy)) event.preventDefault();
      if (intent === "open") return;
      from.pulling = true;
      place(pullOffset(dy), false);
    };
    const onEnd = (event: TouchEvent) => {
      const from = drag.current;
      const finger = event.changedTouches[0];
      if (!from?.pulling || !finger || !refreshesAt(pullOffset(finger.clientY - from.y)))
        return letGo();
      drag.current = undefined;
      void refresh();
    };
    element.addEventListener("touchstart", onStart, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", onEnd);
    element.addEventListener("touchcancel", letGo);
    return () => {
      drag.current = undefined;
      // Auch mitten im Laden, etwa beim Drehen oder Auswählen: Die Liste bliebe sonst verschoben.
      place(0, false);
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", letGo);
    };
  }, [scroller, enabled]);

  return refreshing;
};
