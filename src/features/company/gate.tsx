/** Lädt, was ein Abschnitt der Firmenverwaltung zeigt, oder sagt, warum nichts oder nur Altes da ist. */
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import type { Company } from "@/company-core/api";
import { useCompany } from "@/company-core/queries";
import { Button } from "@/components/ui/button";
import { focusContent } from "@/lib/focus-content";
import { m } from "@/paraglide/messages";

/**
 * „Neu laden“ fragt die ganze Firmenverwaltung neu: Räume, Umzüge und das Protokoll haben eigene
 * Abfragen, die mit derselben Störung gescheitert sein können.
 */
const LoadNotice = ({ text }: { text: string }) => {
  const queryClient = useQueryClient();
  const notice = useRef<HTMLDivElement>(null);
  // Mit dem Hinweis verschwindet der Knopf: Der Fokus geht vorher in den Inhalt statt auf `body`.
  useLayoutEffect(() => {
    const shown = notice.current;
    return () => {
      if (shown?.contains(document.activeElement)) focusContent(["main"]);
    };
  }, []);
  return (
    <div
      ref={notice}
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 text-[13px]"
    >
      <span className="min-w-0 flex-1 break-words">{text}</span>
      <Button onClick={() => void queryClient.invalidateQueries({ queryKey: ["company"] })}>
        {m.pwa_reload()}
      </Button>
    </div>
  );
};

/** Was eine Abfrage gerade hat; null heißt: ohne das Recht (`unlessDenied`). */
type Loading<T> = { data: T | null | undefined; error: Error | null };

/** Mehrere Abfragen als eine: Ein Abschnitt steht erst mit allen da, und ein Hinweis gilt für alle. */
export const together = <T extends unknown[]>(
  ...queries: { [K in keyof T]: Loading<T[K]> }
): Loading<T> => {
  const parts = queries.map(({ data }) => data);
  const error = queries.find((query) => query.error)?.error ?? null;
  if (parts.includes(null)) return { data: null, error };
  return { data: parts.includes(undefined) ? undefined : (parts as T), error };
};

/**
 * `data` ist null ohne das Recht (`unlessDenied`). Lädt es später einmal nicht neu, bleibt der Inhalt:
 * Darin steht vielleicht gerade ein Passwort oder Token, das es nur einmal gibt.
 */
export const LoadedGate = <T,>({
  query: { data, error },
  children,
}: {
  query: Loading<T>;
  children: (data: T) => ReactNode;
}) => {
  if (data === null) return <p className="m-0 text-[14px] text-muted">{m.company_forbidden()}</p>;
  const reason = error?.message;
  return (
    <>
      {/* Immer da und mit aria-live: Nur so liest ein Screenreader den Hinweis auch hinter einem Dialog
          vor (aria-hidden lässt solche Bereiche frei). Leer zählt er nicht zum Abstand der Seite. */}
      <div aria-live="polite" className="empty:absolute">
        {reason === undefined ? null : (
          <LoadNotice
            text={
              data === undefined ? m.common_error({ message: reason }) : m.company_stale({ reason })
            }
          />
        )}
      </div>
      {data === undefined ? (
        error ? null : (
          <p className="m-0 text-[14px] text-muted">{m.common_loading()}</p>
        )
      ) : (
        children(data)
      )}
    </>
  );
};

export const CompanyGate = ({ children }: { children: (company: Company) => ReactNode }) => (
  <LoadedGate query={useCompany()}>{children}</LoadedGate>
);
