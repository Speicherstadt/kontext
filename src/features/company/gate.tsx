/** Lädt, was ein Abschnitt der Firmenverwaltung zeigt, oder sagt, warum nichts oder nur Altes da ist. */
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Company } from "@/company-core/api";
import { useCompany } from "@/company-core/queries";
import { Button } from "@/components/ui/button";
import { m } from "@/paraglide/messages";

/**
 * „Neu laden“ fragt die ganze Firmenverwaltung neu: Räume, Umzüge und das Protokoll haben eigene
 * Abfragen, die mit derselben Störung gescheitert sein können.
 */
const LoadNotice = ({ text }: { text: string }) => {
  const queryClient = useQueryClient();
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
      <span className="min-w-0 flex-1 break-words">{text}</span>
      <Button onClick={() => void queryClient.invalidateQueries({ queryKey: ["company"] })}>
        {m.pwa_reload()}
      </Button>
    </div>
  );
};

/**
 * `data` ist null ohne das Recht (`unlessDenied`). Lädt es später einmal nicht neu, bleibt der Inhalt:
 * Darin steht vielleicht gerade ein Passwort oder Token, das es nur einmal gibt.
 */
export const LoadedGate = <T,>({
  query: { data, error },
  children,
}: {
  query: { data: T | null | undefined; error: Error | null };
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
