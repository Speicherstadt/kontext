/** Das Symbol über der Mail-Liste beim Ziehen zum Aktualisieren (use-pull-to-refresh.ts, #783). */
import { RefreshCw } from "lucide-react";
import { type RefObject, useRef } from "react";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { m } from "@/paraglide/messages";
import { type FetchPlace, useRefreshMails } from "./use-refresh-mails";

type Props = { indicatorRef: RefObject<HTMLSpanElement | null>; refreshing: boolean };

/** Dreht sich mit dem Finger und wird kräftig, sobald das Loslassen neu lädt. */
const PullIndicator = ({ indicatorRef, refreshing }: Props) => (
  <div className="pointer-events-none absolute inset-x-0 top-0 flex h-14 items-center justify-center md:hidden">
    <span ref={indicatorRef} className="text-muted opacity-0 data-[ready]:text-fg">
      <RefreshCw size={20} aria-hidden="true" className={refreshing ? "animate-spin" : undefined} />
    </span>
    {/* Kein `role="status"`: Die Ansage steht immer da, die Statusrolle gehört den Meldungen. */}
    <span aria-live="polite" className="sr-only">
      {refreshing ? m.common_loading() : null}
    </span>
  </div>
);

/** Die Geste für die Mail-Liste; zurück kommt ihr Symbol, das hinter dem Inhalt im Rahmen steht. */
export const useListPull = (
  scroller: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  enabled: boolean,
  place?: FetchPlace,
) => {
  const indicator = useRef<HTMLSpanElement>(null);
  const refreshing = usePullToRefresh(
    { scroller, content, indicator },
    enabled,
    useRefreshMails(place),
  );
  return <PullIndicator indicatorRef={indicator} refreshing={refreshing} />;
};
