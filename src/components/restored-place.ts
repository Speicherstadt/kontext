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

/** Was die Adresse einer solchen Stelle nennt, etwa die offene Mail; sonst null. */
export const useRestored = (): { email?: string } | null =>
  useRouterState({
    select: ({ location }) => (location.state.restored ? location.search : null),
  });

/**
 * Was wieder aufgehen sollte, gibt es nicht mehr (gelöscht, während man woanders war): zurück zur
 * Liste. Am Handy stünde man sonst vor einer leeren Seite ohne Tab-Leiste. `keys`: was die Adresse
 * davon nennt, eine Konstante. Die Stelle bleibt eine wieder aufgegangene, falls noch etwas fehlt.
 */
export const useLeaveMissing = (missing: boolean, keys: readonly string[]): void => {
  const navigate = useNavigate();
  const leave = useRestored() !== null && missing;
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
