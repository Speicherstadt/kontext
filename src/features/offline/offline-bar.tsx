/** Ohne Netz in der installierten App: dass sie nur zeigt, was auf dem Gerät liegt, und von wann. */
import { useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { WifiOff } from "lucide-react";
import { useCallback, useSyncExternalStore } from "react";
import { noteDate } from "@/lib/format";
import { readingOffline } from "@/lib/reading-offline";
import { m } from "@/paraglide/messages";
import { asOf } from "./as-of";

const Text = () => {
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const subscribe = useCallback(
    (listener: () => void) => queryClient.getQueryCache().subscribe(listener),
    [queryClient],
  );
  const at = useSyncExternalStore(subscribe, () => asOf(queryClient, pathname));
  return at === null
    ? m.offline_bar_plain()
    : m.offline_bar({ time: noteDate(new Date(at).toISOString()) });
};

export const OfflineBar = () => {
  const reading = readingOffline.use();
  return (
    // Immer da: Ein Screenreader sagt nur an, was in einem schon vorhandenen Bereich dazukommt.
    <div role="status" className="shrink-0">
      {reading ? (
        <p className="m-0 flex items-center gap-2 border-b border-border bg-subtle px-4 py-2 text-[13px] text-fg">
          <WifiOff size={14} aria-hidden="true" className="shrink-0 text-muted" />
          <span className="min-w-0">
            <Text />
          </span>
        </p>
      ) : null}
    </div>
  );
};
