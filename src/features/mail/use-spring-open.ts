/**
 * Zugeklapptes öffnet sich, wenn eine gezogene Mail darauf ruht (#553): So ist auch ein Ordner
 * darin erreichbar, ohne das Ziehen abzubrechen.
 */
import { type DragEvent, useEffect, useRef } from "react";
import { dragsMail } from "./mail-drag";

/** So lange ruht eine gezogene Mail auf der Überschrift, bis der Abschnitt aufgeht. */
const REST_MS = 500;

/** Props für die Überschrift; ohne `onOpen`, also wenn schon offen, keine. */
export const useSpringOpen = (onOpen: (() => void) | undefined) => {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!onOpen) return {};
  return {
    onDragEnter: (event: DragEvent<HTMLElement>) => {
      // Der Wechsel vom Pfeil zum Text meldet sich auch hier; die Uhr läuft dabei weiter.
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      if (!dragsMail(event)) return;
      cancel();
      timer.current = setTimeout(onOpen, REST_MS);
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      cancel();
    },
    onDrop: cancel,
  };
};
