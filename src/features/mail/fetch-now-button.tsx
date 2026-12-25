/** „Jetzt abrufen“ im Kopf der Mail-Liste: holt alle weiteren Postfächer sofort ab (#569). */
import { RefreshCw } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import type { ExternalAccount } from "@/external-accounts/api";
import { fetchNote, lastFetch, showsFetchNow } from "@/external-accounts/fetch-now";
import { useFetchAllNow } from "@/external-accounts/queries";
import { cn } from "@/lib/cn";
import { LOCALE } from "@/lib/locale";
import { m } from "@/paraglide/messages";

/** Mit Datum wie in den Einstellungen: ein Abruf von gestern sieht nicht aus wie einer von heute. */
const time = (iso: string) =>
  new Date(iso).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" });

/** Der Hinweis: wann zuletzt abgerufen wurde und, falls der Server etwas zu sagen hatte, was. */
const hint = (accounts: ExternalAccount[]) => {
  const last = lastFetch(accounts);
  const note = fetchNote(accounts);
  return [
    m.external_run(),
    ...(last ? [m.external_last({ time: time(last) })] : []),
    ...(note ? [`${note.email}: ${note.lastError}`] : []),
  ].join(" · ");
};

/**
 * Steht im Posteingang, sobald ein weiteres Postfach abrufbar ist, mit `folderId` nur im Ordner, in
 * den eins abholt. Das Symbol dreht sich und wird kräftiger (auch bei „Bewegung reduzieren“
 * sichtbar), solange der Aufruf läuft oder ein Konto noch abruft. `aria-disabled` statt `disabled`:
 * Der Knopf behält den Fokus.
 */
export const FetchNowButton = ({ folderId }: { folderId?: string }) => {
  const { accounts, run } = useFetchAllNow();
  const toast = useToast();
  if (!showsFetchNow(accounts, folderId)) return null;
  const busy = run.isPending || accounts.some((account) => account.status === "running");
  const fetchNow = () => {
    if (run.isPending) return;
    run.mutate(undefined, {
      onError: (error) => toast.show(m.common_error({ message: error.message }), "error"),
    });
  };
  return (
    <Tooltip label={hint(accounts)}>
      <button
        type="button"
        aria-label={m.external_run()}
        aria-busy={busy}
        aria-disabled={run.isPending}
        onClick={fetchNow}
        className={cn(
          "tap-area flex h-7 shrink-0 items-center self-center rounded-md px-1.5 hover:bg-hover",
          busy ? "text-fg" : "text-muted",
        )}
      >
        <RefreshCw size={14} aria-hidden="true" className={cn(busy && "animate-spin")} />
      </button>
    </Tooltip>
  );
};
