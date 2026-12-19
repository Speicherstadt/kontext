/** „Jetzt abrufen“ im Kopf der Mail-Liste: holt alle weiteren Postfächer sofort ab (#569). */
import { RefreshCw } from "lucide-react";
import { Tooltip } from "@/components/ui/tooltip";
import { lastFetch, showsFetchNow } from "@/external-accounts/fetch-now";
import { useFetchAllNow } from "@/external-accounts/queries";
import { cn } from "@/lib/cn";
import { LOCALE } from "@/lib/locale";
import { m } from "@/paraglide/messages";

const time = (iso: string) => new Date(iso).toLocaleTimeString(LOCALE, { timeStyle: "short" });

/**
 * Steht im Posteingang, sobald ein weiteres Postfach abrufbar ist, mit `folderId` nur im Ordner, in den
 * eins abholt. Das Symbol dreht sich, solange der Aufruf läuft oder ein Konto noch abruft.
 */
export const FetchNowButton = ({ folderId }: { folderId?: string }) => {
  const { accounts, run } = useFetchAllNow();
  if (!showsFetchNow(accounts, folderId)) return null;
  const last = lastFetch(accounts);
  const busy = run.isPending || accounts.some((account) => account.status === "running");
  return (
    <Tooltip
      label={
        last ? `${m.external_run()} · ${m.external_last({ time: time(last) })}` : m.external_run()
      }
    >
      <button
        type="button"
        aria-label={m.external_run()}
        aria-busy={busy}
        disabled={run.isPending}
        onClick={() => run.mutate(undefined)}
        className="flex h-7 shrink-0 items-center self-center rounded-md px-1.5 text-muted hover:bg-hover disabled:opacity-60"
      >
        <RefreshCw size={14} aria-hidden="true" className={cn(busy && "animate-spin")} />
      </button>
    </Tooltip>
  );
};
