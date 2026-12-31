/**
 * Sagt den Ansichten darin am Handy über `data-slide`, von welcher Seite sie hereingleiten. Die
 * Bewegung selbst ist die Klasse `enter-screen` (styles.css) an jeder Ansicht: Sie beginnt von
 * allein, wenn die Ansicht aus `display: none` auftaucht.
 */
import { useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { keepsHead, type Place, type Slide, slideBetween } from "./screen-slide";

/**
 * Ob der Browser den Schritt im Verlauf schon selbst zeigt (Wisch vom Rand unter iOS und Android):
 * Ein zweites Hereingleiten danach wirkte wie ein Ruckler.
 */
const useBrowserMoves = () => {
  const [moves, setMoves] = useState(false);
  useEffect(() => {
    const note = (event: PopStateEvent) => setMoves(event.hasUAVisualTransition === true);
    // Vor dem Router, der auf dasselbe Ereignis hin die Seite wechselt.
    window.addEventListener("popstate", note, { capture: true });
    return () => window.removeEventListener("popstate", note, { capture: true });
  }, []);
  return [moves, setMoves] as const;
};

/**
 * Die Seite, die gerade gezeichnet ist, nicht die Adresse: Sie wechselt schon, während die alte
 * Ansicht noch steht, und die finge dann selbst an zu gleiten.
 */
const useShownPlace = (): Place => ({
  pathname: useRouterState({ select: ({ matches }) => matches.at(-1)?.pathname ?? "" }),
  search: useRouterState({
    select: ({ matches }) => matches.at(-1)?.search as Place["search"] | undefined,
  }),
});

export const ScreenMotion = ({ children }: { children: ReactNode }) => {
  const place = useShownPlace();
  const restored = useRouterState({ select: ({ location }) => location.state.restored === true });
  const [browserMoves, setBrowserMoves] = useBrowserMoves();
  const [shown, setShown] = useState<{ place: Place; slide?: Slide; headStays?: boolean }>({
    place,
  });
  // Noch im Zeichnen: Richtung und neue Ansicht müssen zusammen ankommen.
  if (shown.place.pathname !== place.pathname || shown.place.search !== place.search) {
    const still = browserMoves || restored;
    setShown({
      place,
      slide: still ? undefined : slideBetween(shown.place, place),
      headStays: !still && keepsHead(shown.place, place),
    });
    setBrowserMoves(false);
  }
  return (
    <div
      data-slide={shown.slide}
      data-head-stays={(shown.slide && shown.headStays) || undefined}
      className="flex min-w-0 flex-1"
    >
      {children}
    </div>
  );
};
