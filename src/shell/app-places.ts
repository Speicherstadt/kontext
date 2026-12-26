/**
 * Leiste, Tab-Leiste, „Mehr“ und die Tastenkürzel führen in eine App dorthin zurück, wo man zuletzt
 * war; wer schon in ihr ist, kommt zu ihrer Standardansicht. Nur im Arbeitsspeicher: Neu laden und
 * Abmelden (das neu lädt) vergessen es.
 */
import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { type AppPlace, placeOf } from "@/lib/app-place";
import { createStore } from "@/lib/store";

const places = createStore<Readonly<Record<string, AppPlace>>>({});

/** Einmal im Rahmen der App: merkt sich jede Stelle, an der man ist. */
export const useRememberPlaces = (): void => {
  const location = useRouterState({ select: (state) => state.location });
  useEffect(() => {
    const place = placeOf(location.pathname, location.search);
    if (place) places.set({ ...places.get(), [place.app]: place });
  }, [location]);
};

/** Wohin die Navigation bei dieser App führt, für `<Link>` und `navigate`. */
export const useAppTarget = () => {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const known = places.use();
  return (app: string) => {
    if (pathname.startsWith(app)) return { to: app, search: {}, state: { startView: true } };
    const place = known[app];
    return place
      ? { to: place.to, search: place.search, state: { restored: true } }
      : { to: app, search: {}, state: {} };
  };
};
