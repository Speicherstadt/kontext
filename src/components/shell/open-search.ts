/**
 * Ob die Suche über alles offen ist (features/search/global-search.tsx) und wohin der Fokus danach
 * zurückkehrt. Hier, damit ein Bereich sie öffnen kann, ohne sie zu kennen: Sie zeigt selbst Bereiche.
 */
import { returnTarget } from "@/components/ui/confirm";
import { createStore } from "@/lib/store";

const search = createStore<{ returnTo: HTMLElement | null } | null>(null);

export const useOpenedSearch = search.use;
export const openSearch = () => search.set({ returnTo: returnTarget() });
export const closeSearch = () => search.set(null);
