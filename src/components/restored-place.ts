/**
 * Eine Stelle, an die die Navigation zurückgeführt hat (src/shell/app-places.ts), statt dass jemand
 * sie eben geöffnet hätte. Der Eintrag im Verlauf sagt es; der nächste Klick darin hebt es auf.
 */
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

declare module "@tanstack/history" {
  interface HistoryState {
    /** Beim Wechsel der App wieder aufgegangen. */
    restored?: boolean;
    /** Noch einmal auf die App geklickt, in der man schon ist: ihre Standardansicht. */
    startView?: boolean;
  }
}

/** Ob die Seite eine solche Stelle ist. */
export const useRestored = (): boolean =>
  useRouterState({ select: ({ location }) => Boolean(location.state.restored) });

/**
 * Was wieder aufgehen sollte, gibt es nicht mehr (gelöscht, während man woanders war): zurück zur
 * Liste. Am Handy stünde man sonst vor einer leeren Seite ohne Tab-Leiste. `keys`: was die Adresse
 * davon nennt, eine Konstante. Die Stelle bleibt eine wieder aufgegangene, falls noch etwas fehlt.
 */
export const useLeaveMissing = (missing: boolean, keys: readonly string[]): void => {
  const navigate = useNavigate();
  // Beim Verlassen nennt die Adresse schon die nächste Seite, während diese noch steht. Fehlt nichts,
  // zeichnet ein Wechsel die Seite auch nicht neu: Beim Löschen eines Kanals verschwände sonst die
  // Unterhaltung, bevor am Handy die Liste da ist, die den Fokus nimmt.
  const leave = useRouterState({
    select: ({ location, resolvedLocation }) =>
      missing && Boolean(location.state.restored) && location.href === resolvedLocation?.href,
  });
  useEffect(() => {
    if (!leave) return;
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, ...Object.fromEntries(keys.map((key) => [key, undefined])) }),
      state: true,
      replace: true,
    });
  }, [leave, keys, navigate]);
};
