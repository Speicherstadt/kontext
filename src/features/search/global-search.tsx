/**
 * Die Suche über alles: Strg+K (Cmd+K) und die Knöpfe öffnen sie (components/shell/open-search.ts).
 * Hier nur Taste und Dialog; Feld und Treffer lädt der erste Aufruf nach, der Start bleibt klein.
 */
import { lazy, Suspense, useEffect, useRef } from "react";
import { closeSearch, openSearch, useOpenedSearch } from "@/components/shell/open-search";
import { Dialog } from "@/components/ui/dialog";
import { onApple } from "@/components/ui/kbd";
import { focusContent } from "@/lib/focus-content";
import { dialogOpen, isSearchKey } from "@/lib/shortcuts";
import { m } from "@/paraglide/messages";
import type { Hit } from "./hit";

const SearchPanel = lazy(() =>
  import("./search-panel").then((module) => ({ default: module.SearchPanel })),
);

/** Ein offenes Menü oder eine Auswahl hat die Tastatur für sich, wie ein Dialog. */
const inMenu = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[role="menu"], [role="listbox"]') !== null;

const useSearchKey = () =>
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isSearchKey(event, onApple())) return;
      // Auch wo sie ruht: Der Browser spränge sonst in seine Adressleiste.
      event.preventDefault();
      if (!event.repeat && !dialogOpen() && !inMenu(event.target)) openSearch();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

/** Nach einem Treffer steht der Fokus darin; ein Termin öffnet sich als Dialog und nimmt ihn selbst. */
const focusHit = () =>
  requestAnimationFrame(() => {
    if (!dialogOpen()) focusContent(["main", "[data-skip-target]"]);
  });

export const GlobalSearch = () => {
  const opened = useOpenedSearch();
  const returnTo = useRef<HTMLElement | null>(null);
  if (opened) returnTo.current = opened.returnTo;
  useSearchKey();
  const pick = (hit: Hit) => {
    returnTo.current = null;
    closeSearch();
    void hit.open()?.then(focusHit);
  };
  return (
    <Dialog
      open={opened !== null}
      onOpenChange={(open) => {
        if (!open) closeSearch();
      }}
      title={m.search_all_open()}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (returnTo.current?.isConnected) returnTo.current.focus();
      }}
      className="h-[calc(var(--app-height,100dvh)-var(--safe-top)-8px)] overflow-hidden md:h-[min(560px,calc(var(--app-height,100dvh)-32px))] md:w-[min(640px,calc(100vw-32px))]"
    >
      <Suspense fallback={<p className="m-0 text-[14px] text-muted">{m.common_loading()}</p>}>
        <SearchPanel onPick={pick} onClose={closeSearch} />
      </Suspense>
    </Dialog>
  );
};
