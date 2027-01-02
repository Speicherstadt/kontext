/**
 * Eine Kachel der Startseite: der Rahmen wie die Kacheln einer Unterhaltung (mail/mail-card.tsx),
 * die Zeilen in tile-row.tsx. Die Überschrift führt zu allem.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Link, type LinkProps } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Children, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/placeholder";
import { cn } from "@/lib/cn";
import type { StartTile } from "@/lib/start-tiles";
import { m } from "@/paraglide/messages";
import { EmptyPlaceholder, RowPlaceholders, TILE } from "./tile-placeholder";
import { EMPTY_TEXT, EMPTY_TITLE } from "./tile-row";

/** Ob eine Quelle noch lädt oder nicht antwortet; die anderen Kacheln stört das nicht. */
export type SourceState = { isPending: boolean; noAnswer: boolean };

/** `expected`: So viele Zeilen hatte die Kachel hier zuletzt; so groß ist sie, solange sie lädt. */
export type TileState = SourceState & { expected: number };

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
  id,
  title,
  count,
  note,
  all,
  state: { isPending, noAnswer, expected },
  empty,
  children,
}: {
  id: StartTile;
  title: string;
  /** Wie viele es insgesamt sind, „20+“, wenn es mehr sind als geladen; 0 bleibt weg. */
  count: number | string;
  note?: string | null;
  /** Wohin die Überschrift führt. */
  all: Pick<LinkProps, "to" | "search" | "params">;
  state: TileState;
  empty: string;
  /** Die Zeilen, jede ein `<li>`. */
  children: ReactNode;
}) => {
  // Erst wenn alle Postfächer oder Kalender geantwortet haben: Sonst schrumpfte die Kachel auf die erste
  // Antwort und schöbe beim Wachsen weg, was man gerade antippt.
  const waits = isPending && !noAnswer;
  const rows = waits ? 0 : Children.count(children);
  const isEmpty = !rows && !noAnswer && (!waits || expected === 0);
  return (
    <section aria-label={title} className={TILE}>
      <Link
        {...all}
        className="flex items-center gap-2 rounded-[10px] px-2 py-2 text-[14px] leading-5 text-fg no-underline hover:bg-hover"
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
          {/* Nur der Titel ist die Überschrift, der Satz einer leeren Kachel nicht. */}
          <h2 className={cn("m-0 text-[14px] leading-5 font-semibold", isEmpty && EMPTY_TITLE)}>
            {title}
          </h2>
          {/* Enger als der Titel: So ist die Kopfzeile mit und ohne Zähler gleich hoch. */}
          {count && !waits ? (
            <span className="font-mono text-[12px] leading-4 font-normal text-muted">{count}</span>
          ) : null}
          {note && !waits ? (
            <span className="text-[12px] leading-4 font-normal text-muted">{note}</span>
          ) : null}
          {isEmpty ? (
            waits ? (
              <EmptyPlaceholder />
            ) : (
              <span className={EMPTY_TEXT}>{empty}</span>
            )
          ) : null}
        </span>
        <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
      </Link>
      {rows ? <ul className="m-0 flex list-none flex-col p-0">{children}</ul> : null}
      {noAnswer ? <NoAnswer /> : null}
      {waits ? (
        <Loading>
          <RowPlaceholders id={id} count={expected} />
        </Loading>
      ) : null}
    </section>
  );
};
