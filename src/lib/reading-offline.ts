/**
 * Ob die installierte App gerade ohne Netz liest (src/offline): Sie zeigt, was auf dem Gerät liegt,
 * und ändert nichts. Im Browser-Tab immer aus.
 */
import { m } from "@/paraglide/messages";
import { createStore } from "./store";

export const readingOffline = createStore(false);

/** Für jede Änderung und alles, was nicht auf dem Gerät liegt. */
export const offlineRefusal = (): Error =>
  Object.assign(new Error(m.offline_refused()), { name: "OfflineError" });
