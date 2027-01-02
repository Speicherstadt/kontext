/**
 * Was noch lädt, in der Größe dessen, was kommt: So bleibt stehen, was darunter liegt. Ohne Router
 * und Daten, denn auch der Ladezustand der App zeigt sie (shell/start-screen.tsx).
 */
import { Bar, rowWidths } from "@/components/ui/placeholder";
import { cn } from "@/lib/cn";
import type { StartTile } from "@/lib/start-tiles";
import {
  EMPTY_TEXT,
  EMPTY_TITLE,
  ROW,
  RowEnd,
  RowIcon,
  RowMain,
  RowName,
  RowText,
} from "./tile-row";

/** Der Rahmen der Seite: eine Spalte in jeder Breite, 1040 px und der Rand. */
export const START_PAGE =
  "mx-auto flex max-w-[1104px] flex-col gap-6 px-4 pt-4 pb-10 md:px-8 md:pt-6";

export const TILE = "rounded-xl border border-border bg-bg p-2";

/** Anstelle der Begrüßung, solange der Name fehlt. */
export const GreetingPlaceholder = () => (
  <span aria-hidden="true" className="flex h-7 items-center">
    <Bar className="h-5 w-52 rounded-md" />
  </span>
);

/** Anstelle der Zeile unter dem Datum (day-line.tsx). */
export const DayLinePlaceholder = () => (
  <span aria-hidden="true" className="flex h-5 items-center">
    <Bar className="w-60 max-w-full" />
  </span>
);

/** So hoch ist eine Zeile am Handy; ab `md` haben alle dieselbe Höhe. */
const PHONE_HEIGHT: Record<StartTile, string> = {
  events: "h-16.5",
  mails: "h-16.5",
  tasks: "h-16",
  assigned: "h-16.5",
  calls: "h-16.25",
  chat: "h-16.25",
};

export const RowPlaceholders = ({ id, count }: { id: StartTile; count: number }) => (
  <ul aria-hidden="true" className="m-0 flex list-none flex-col p-0">
    {Array.from({ length: count }, (_, index) => {
      const [first, second] = rowWidths(index, 2);
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: feste Zeilen ohne eigene Kennung
        <li key={index} className={cn(ROW, "hover:bg-transparent", PHONE_HEIGHT[id])}>
          <RowIcon>
            <Bar className="size-7" />
          </RowIcon>
          <RowText>
            <RowName>
              <Bar className={first} />
            </RowName>
            <RowMain>
              <Bar className={second} />
            </RowMain>
            <RowEnd>
              <Bar className="w-10" />
            </RowEnd>
          </RowText>
        </li>
      );
    })}
  </ul>
);

/** Anstelle des Satzes einer Kachel, die zuletzt leer war. */
export const EmptyPlaceholder = () => (
  <span aria-hidden="true" className={cn(EMPTY_TEXT, "flex h-5 items-center")}>
    <Bar className="w-40" />
  </span>
);

/** Eine ganze Kachel, solange noch nicht einmal die Überschrift da ist. */
export const TilePlaceholder = ({ id, rows }: { id: StartTile; rows: number }) => (
  <div className={TILE}>
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-2">
      <span className={cn("flex h-5 items-center", rows === 0 && EMPTY_TITLE)}>
        <Bar className="w-28" />
      </span>
      {rows === 0 ? <EmptyPlaceholder /> : null}
    </div>
    <RowPlaceholders id={id} count={rows} />
  </div>
);
