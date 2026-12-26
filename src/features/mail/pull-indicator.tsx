/** Das Symbol über der Mail-Liste beim Ziehen zum Aktualisieren (use-pull-to-refresh.ts, #783). */
import { RefreshCw } from "lucide-react";
import type { RefObject } from "react";
import { m } from "@/paraglide/messages";

type Props = { indicatorRef: RefObject<HTMLSpanElement | null>; refreshing: boolean };

/** Dreht sich mit dem Finger und wird kräftig, sobald das Loslassen neu lädt. */
export const PullIndicator = ({ indicatorRef, refreshing }: Props) => (
  <div className="pointer-events-none absolute inset-x-0 top-0 flex h-14 items-center justify-center md:hidden">
    <span ref={indicatorRef} className="text-muted opacity-0 data-[ready]:text-fg">
      <RefreshCw size={20} aria-hidden="true" className={refreshing ? "animate-spin" : undefined} />
    </span>
    <span role="status" className="sr-only">
      {refreshing ? m.common_loading() : null}
    </span>
  </div>
);
