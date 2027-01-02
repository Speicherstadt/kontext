/**
 * What the app shows while it starts (the session check, the JMAP session, the first route): the
 * shape of the logged-in page – rail, sidebar, list and pane on a desktop, the list and the tab
 * bar on a phone – with bars in the place of the content. It needs no router, sign-in or data, so
 * main.tsx can show it before any of them exists; the `_app` route shows it while it is pending.
 */
import { shownIdentity } from "@/app-identity/shown";
import { AppIcon } from "@/components/app-mark";
import { useListColumn } from "@/components/shell/list-column";
import { openWith } from "@/components/shell/open-with";
import { Bar, ListPlaceholder, Loading, PlaceholderNav } from "@/components/ui/placeholder";
import { tileChoice, tileRows } from "@/features/start/settings";
import {
  DayLinePlaceholder,
  GreetingPlaceholder,
  START_PAGE,
  TilePlaceholder,
} from "@/features/start/tile-placeholder";
import { cn } from "@/lib/cn";
import { expectedTiles } from "@/lib/start-tiles";

/** Pages without the app's frame: the sign-in and what people outside open from a link. */
const PUBLIC_PAGES = new Set(["login", "rsvp", "s", "meet", "agent-consent", "second-step"]);

/**
 * Whether the path leads into the logged-in app, so the start screen has its shape. The demo's
 * path comes from the "#" and may carry its query.
 */
export const opensApp = (path: string): boolean => !PUBLIC_PAGES.has(path.split(/[/?#]/)[1] ?? "");

/** Ob der Pfad die Startseite zeigt: `/start`, und `/`, solange Kontext damit öffnet. */
export const opensStart = (path: string): boolean => {
  const page = path.split(/[?#]/)[0];
  return page === "/start" || (page === "/" && openWith.read() === "/start");
};

const TabBarPlaceholder = () => (
  <div
    aria-hidden="true"
    className="flex shrink-0 justify-around border-t border-border bg-bg px-3 pt-2 safe-bottom md:hidden"
  >
    {Array.from({ length: 5 }, (_, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: fixed tabs without identity
      <div key={index} className="flex w-16 flex-col items-center gap-1">
        <Bar className="size-6 rounded-md" />
        <span className="flex h-4 items-center">
          <Bar className="h-2 w-10" />
        </span>
      </div>
    ))}
  </div>
);

const RailPlaceholder = () => (
  <div
    aria-hidden="true"
    className="hidden h-full w-[60px] shrink-0 flex-col items-center gap-1.5 border-r border-border bg-side py-3.5 md:flex"
  >
    <AppIcon color={shownIdentity().color} className="mb-3.5 size-8" />
    {Array.from({ length: 6 }, (_, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: fixed buttons without identity
      <div key={index} className="flex size-10 items-center justify-center">
        <Bar className="size-[18px] rounded-md" />
      </div>
    ))}
  </div>
);

const SidebarPlaceholder = () => (
  <div
    aria-hidden="true"
    className="hidden h-full w-sidebar shrink-0 flex-col gap-5 border-r border-border bg-side px-3 py-4 lg:flex"
  >
    <Bar className="h-9 w-full rounded-lg" />
    <PlaceholderNav count={8} />
  </div>
);

const ListColumn = () => {
  const { className, style } = useListColumn();
  return (
    <div className={cn("flex", className)} style={style}>
      <ListPlaceholder footer={<TabBarPlaceholder />} />
    </div>
  );
};

/** Überschrift und Kacheln der Startseite, so groß wie zuletzt (features/start/start-page.tsx). */
const TilesPlaceholder = () => (
  <div className="flex h-full min-w-0 flex-1 flex-col">
    <Loading className="min-h-0 flex-1 overflow-hidden">
      <div aria-hidden="true" className={cn(START_PAGE, "pb-0")}>
        <div className="flex h-22 flex-col">
          <GreetingPlaceholder />
          <Bar className="mt-2.5 mb-auto w-32" />
          <DayLinePlaceholder />
        </div>
        <div className="flex flex-col gap-4">
          {expectedTiles(tileChoice.get(), tileRows.get()).map(({ id, rows }) => (
            <TilePlaceholder key={id} id={id} rows={rows} />
          ))}
        </div>
      </div>
    </Loading>
    <TabBarPlaceholder />
  </div>
);

/** The whole page's shape: the columns of `AppShell` and `MailLayout`, or the start page's tiles. */
export const StartScreen = ({ tiles = false }: { tiles?: boolean }) => (
  <div className="flex h-[var(--app-height,100dvh)] overflow-hidden bg-bg text-fg safe-top md:pt-0">
    <RailPlaceholder />
    {/* Die Spalten ohne die Leiste, wie in `AppShell`: Darauf bezieht sich die Breite der Liste. */}
    <div className="flex min-w-0 flex-1">
      {tiles ? (
        <TilesPlaceholder />
      ) : (
        <>
          <SidebarPlaceholder />
          <ListColumn />
          <div className="hidden h-full min-w-0 flex-1 md:flex" />
        </>
      )}
    </div>
  </div>
);
