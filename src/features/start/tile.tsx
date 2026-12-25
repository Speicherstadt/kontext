/**
 * Eine Kachel der Startseite: der Rahmen wie die Kacheln einer Unterhaltung (mail/mail-card.tsx),
 * die Zeilen wie in der Mailliste (mail/message-row.tsx). Die Überschrift führt zu allem.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Link, type LinkProps } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Children, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Loading, PlaceholderRows } from "@/components/ui/placeholder";
import { m } from "@/paraglide/messages";

/** Eine Zeile, in Maßen, Ecken, Hover und Fokus wie eine Mail in der Liste. */
export const ROW =
  "flex rounded-[10px] text-fg no-underline hover:bg-hover focus-visible:-outline-offset-2";

/** Links das Bild oder Symbol, in der Breite der Bilder in der Mailliste. */
export const RowIcon = ({ children }: { children: ReactNode }) => (
  <span className="flex w-10 shrink-0 justify-center pt-3 pl-2">{children}</span>
);

export const RowText = ({ children }: { children: ReactNode }) => (
  <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-3 pr-3 pl-2">{children}</span>
);

/** Ob eine Quelle noch lädt oder nicht antwortet; die anderen Kacheln stört das nicht. */
export type SourceState = { isPending: boolean; noAnswer: boolean };

const NoAnswer = () => {
  const queryClient = useQueryClient();
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 px-2 pb-2">
      <p className="m-0 text-[13px] text-muted">{m.start_no_answer()}</p>
      <Button
        size="sm"
        onClick={() =>
          // Nur was gescheitert ist; der Rest ist da und hält sich selbst aktuell.
          void queryClient.refetchQueries({
            type: "active",
            predicate: ({ state }) => state.status === "error",
          })
        }
      >
        {m.start_retry()}
      </Button>
    </div>
  );
};

export const Tile = ({
  title,
  count,
  note,
  all,
  state: { isPending, noAnswer },
  empty,
  children,
}: {
  title: string;
  /** Wie viele es insgesamt sind, „20+“, wenn es mehr sind als geladen; 0 bleibt weg. */
  count: number | string;
  note?: string | null;
  /** Wohin die Überschrift führt. */
  all: Pick<LinkProps, "to" | "search" | "params">;
  state: SourceState;
  empty: string;
  /** Die Zeilen, jede ein `<li>`. */
  children: ReactNode;
}) => {
  const rows = Children.count(children);
  return (
    <section aria-label={title} className="rounded-xl border border-border bg-bg p-2">
      <h2 className="m-0 text-[14px] font-semibold">
        <Link
          {...all}
          className="flex items-center gap-2 rounded-[10px] px-2 py-2 text-fg no-underline hover:bg-hover"
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
            {title}
            {count ? (
              <span className="font-mono text-[12px] font-normal text-muted">{count}</span>
            ) : null}
            {note ? <span className="text-[12px] font-normal text-muted">{note}</span> : null}
          </span>
          <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
        </Link>
      </h2>
      {rows ? <ul className="m-0 flex list-none flex-col p-0">{children}</ul> : null}
      {noAnswer ? <NoAnswer /> : null}
      {isPending && !noAnswer && !rows ? (
        <Loading>
          <PlaceholderRows count={2} lines={2} />
        </Loading>
      ) : null}
      {rows || isPending || noAnswer ? null : (
        <p className="m-0 px-2 pb-2 text-[13px] text-muted">{empty}</p>
      )}
    </section>
  );
};
