/** The frame of every logged-in page: the app rail on the left (desktop), the page beside it. */
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Compass, Ellipsis, Keyboard, LogOut, Phone, Search, Settings } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useAuth } from "@/auth/auth";
import { useSession } from "@/auth/session";
import {
  NavFactsProvider,
  useMoreItems,
  useNavItems,
  usePhoneNav,
  useTabItems,
} from "@/components/shell/nav-items";
import { openSearch } from "@/components/shell/open-search";
import { TabBarProvider } from "@/components/shell/tab-bar-slot";
import { ShortcutsDialog } from "@/components/shortcuts-dialog";
import {
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { Tooltip } from "@/components/ui/tooltip";
import { useShortcuts } from "@/components/use-shortcuts";
import { useVisibleHeight } from "@/components/use-visible-height";
import { useFrameState } from "@/features/documents/frame-store";
import { useDocumentsUrl } from "@/features/documents/queries";
import { useAppBadges } from "@/features/notifications/app-badges";
import { usePhone } from "@/features/phone/queries";
import { GlobalSearch } from "@/features/search/global-search";
import { restartTour } from "@/features/tour/seen";
import { Tour } from "@/features/tour/tour";
import { cn } from "@/lib/cn";
import { CONTENT, focusContent } from "@/lib/focus-content";
import { type AppBadges, badgeSum } from "@/lib/notifications";
import { appTarget, MORE_TARGET } from "@/lib/tour";
import { m } from "@/paraglide/messages";
import { AccountAvatar, StorageSummary, storageText, useOwnQuota } from "./account-avatar";
import { MenuVersion } from "./menu-version";

/** "Einführung" in the menus: the tour again, from the inbox where it points at most. */
const TourItem = ({ user }: { user: string }) => {
  const navigate = useNavigate();
  return (
    <MenuItem
      onSelect={() => {
        void navigate({ to: "/mail" });
        restartTour(user);
      }}
    >
      <Compass size={16} /> {m.tour_open()}
    </MenuItem>
  );
};

const UserMenu = () => {
  const { logout } = useAuth();
  const { data: session } = useSession();
  const name = session?.username ?? "";
  const quota = useOwnQuota();
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <Tooltip label={quota ? storageText(quota) : undefined} side="right">
          <button
            type="button"
            aria-label={name}
            className="flex items-center justify-center rounded-full outline-offset-2"
          >
            <AccountAvatar name={name} size={30} />
          </button>
        </Tooltip>
      </MenuTrigger>
      <MenuContent side="right" align="end">
        <MenuLabel>{name}</MenuLabel>
        <StorageSummary />
        <MenuSeparator />
        <MenuItem asChild>
          <Link to="/settings" search={{}} className="text-fg no-underline">
            <Settings size={16} /> {m.nav_settings()}
          </Link>
        </MenuItem>
        <TourItem user={name} />
        <MenuItem onSelect={logout}>
          <LogOut size={16} /> {m.logout()}
        </MenuItem>
        <MenuSeparator />
        <MenuVersion />
      </MenuContent>
    </MenuRoot>
  );
};

export const railButton = (active: boolean) =>
  cn(
    "flex size-10 items-center justify-center rounded-[10px] hover:bg-hover",
    active ? "bg-subtle text-fg" : "text-muted hover:text-fg",
  );

/** Hidden from screen readers: the app's name already says the count (`AppName`). */
const UnreadBadge = ({ count, className }: { count: number; className?: string }) =>
  count > 0 ? (
    <span
      aria-hidden="true"
      className={cn(
        "absolute rounded-full bg-accent-fill px-1 font-mono text-[11px] leading-[15px] font-medium text-white",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  ) : null;

/** An app's name with what waits there: unread mail and messages, new invitations and tasks. */
const badgeLabel = (to: string, label: string, count: number) => {
  if (count === 0) return label;
  return to === "/mail" || to === "/chat"
    ? m.nav_unread({ label, count })
    : m.nav_new({ label, count });
};

/**
 * An app's name under its icon, with what waits there for screen readers. Not an aria-label: the
 * name seen with its badge reads "Mail7" to axe, which an aria-label "Mail, 7 ungelesen" does not
 * contain (WCAG 2.5.3, label in name); built from the content, the name is the spoken text.
 */
const AppName = ({ label, spoken }: { label: string; spoken: string }) => (
  <>
    <span aria-hidden="true">{label}</span>
    <span className="sr-only">{spoken}</span>
  </>
);

/** The rail's name of an app, with what waits there. */
const railLabel = (to: string, label: string, badges: AppBadges, unsavedDocuments: boolean) =>
  to === "/documents" && unsavedDocuments
    ? m.nav_documents_unsaved()
    : badgeLabel(to, label, badges[to] ?? 0);

const Rail = ({ onHelp, bell }: { onHelp: () => void; bell: ReactNode }) => {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const badges = useAppBadges();
  const phone = usePhoneNav();
  const { unsaved } = useFrameState();
  return (
    <nav
      aria-label="Apps"
      className="hidden h-full w-[60px] shrink-0 flex-col items-center gap-1.5 border-r border-border bg-side py-3.5 md:flex"
    >
      <div
        aria-hidden="true"
        className="mb-3.5 flex size-8 items-center justify-center rounded-lg bg-primary text-[13px] font-semibold text-onprimary"
      >
        K
      </div>
      {useNavItems().map(({ to, label, icon: Icon }) => {
        const active = pathname.startsWith(to);
        return (
          <Tooltip key={to} label={label()} side="right">
            <Link
              to={to}
              data-tour={appTarget(to)}
              aria-label={railLabel(to, label(), badges, unsaved)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex size-10 items-center justify-center rounded-[10px] hover:bg-hover",
                active ? "bg-subtle text-fg" : "text-muted",
              )}
            >
              <Icon size={20} />
              <UnreadBadge count={badges[to] ?? 0} className="top-0.5 right-0.5" />
              {to === "/documents" && unsaved ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent forced-colors:bg-[CanvasText]"
                />
              ) : null}
            </Link>
          </Tooltip>
        );
      })}
      {phone ? (
        <Tooltip label={m.nav_phone()} side="right">
          <Link
            to="/phone"
            aria-label={m.nav_phone()}
            aria-current={pathname.startsWith("/phone") ? "page" : undefined}
            className={railButton(pathname.startsWith("/phone"))}
          >
            <Phone size={20} />
          </Link>
        </Tooltip>
      ) : null}
      <div className="flex-1" />
      <Tooltip label={m.search_all_open()} shortcut="searchAll" side="right">
        <button
          type="button"
          onClick={openSearch}
          aria-label={m.search_all_open()}
          className={railButton(false)}
        >
          <Search size={20} />
        </button>
      </Tooltip>
      {bell}
      <Tooltip label={m.shortcuts_open()} shortcut="help" side="right">
        <button
          type="button"
          onClick={onHelp}
          aria-label={m.shortcuts_open()}
          className={railButton(false)}
        >
          <Keyboard size={20} />
        </button>
      </Tooltip>
      <Tooltip label={m.nav_settings()} side="right">
        <Link
          to="/settings"
          search={{}}
          aria-label={m.nav_settings()}
          aria-current={pathname.startsWith("/settings") ? "page" : undefined}
          className={cn("mb-1.5", railButton(pathname.startsWith("/settings")))}
        >
          <Settings size={20} />
        </Link>
      </Tooltip>
      <UserMenu />
    </nav>
  );
};

/**
 * "Zum Inhalt springen": the first stop for Tab, seen only while it has the focus, past the rail
 * and the sidebar to the page's own content: where a page marks it (`data-skip-target`, the mail
 * and contact lists before their <main>), else its <main>; not one hidden on a phone's other
 * screen.
 */
const SkipToContent = () => (
  <button
    type="button"
    onClick={() => focusContent(CONTENT)}
    className="sr-only rounded-lg border border-border bg-bg px-3 py-2 text-[14px] font-medium text-fg shadow-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100]"
  >
    {m.nav_skip_to_content()}
  </button>
);

/**
 * `bell`: the notifications (features/notifications), placed in the rail by the route; `notice`: what
 * the whole company should know, across the top.
 */
type ShellProps = { children: ReactNode; bell?: ReactNode; notice?: ReactNode };

export const AppShell = ({ children, bell, notice }: ShellProps) => {
  const { enabled, allowed } = usePhone();
  const facts = { documents: Boolean(useDocumentsUrl()), phone: enabled && allowed };
  return (
    <NavFactsProvider facts={facts}>
      <ShellFrame bell={bell} notice={notice}>
        {children}
      </ShellFrame>
    </NavFactsProvider>
  );
};

const ShellFrame = ({ children, bell, notice }: ShellProps) => {
  useVisibleHeight();
  const navigate = useNavigate();
  const [help, setHelp] = useState(false);
  // "?" shows all shortcuts, 1–6 switch between the apps.
  const items = useNavItems();
  useShortcuts(
    {
      "?": () => setHelp(true),
      ...Object.fromEntries(
        items.map(({ to }, index) => [String(index + 1), () => void navigate({ to })]),
      ),
    },
    { onCheckbox: true },
  );
  return (
    <div className="flex h-[var(--app-height,100dvh)] flex-col overflow-hidden bg-bg text-fg safe-top md:pt-0">
      <SkipToContent />
      {notice}
      <div className="flex min-h-0 flex-1">
        <Rail onHelp={() => setHelp(true)} bell={bell} />
        <div className="flex min-w-0 flex-1">
          <TabBarProvider tabBar={<ShellTabBar />}>{children}</TabBarProvider>
        </div>
      </div>
      <ShortcutsDialog open={help} onOpenChange={setHelp} />
      <GlobalSearch />
      <Tour />
    </div>
  );
};

/** Not an app: what waits under "Mehr" is mixed, so it is "neu". */
const MORE = "more";

/** "Mehr" in the tab bar: the apps not in it, the account and signing out. */
const MoreMenu = ({ badges }: { badges: AppBadges }) => {
  const { logout } = useAuth();
  const { data: session } = useSession();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const moreItems = useMoreItems();
  const active = [...moreItems.map((entry) => entry.to), "/settings"].some((to) =>
    pathname.startsWith(to),
  );
  // An app moved under "Mehr" keeps its badge on the phone: on "Mehr" and on its entry.
  const countOf = (to: string) => badges[to] ?? 0;
  const count = badgeSum(
    badges,
    moreItems.map(({ to }) => to),
  );
  return (
    <MenuRoot>
      <MenuTrigger
        data-tour={MORE_TARGET}
        className={cn(
          "relative flex w-16 flex-col items-center gap-1 text-[11px]",
          active ? "font-medium text-fg" : "text-muted",
        )}
      >
        <Ellipsis size={24} />
        <AppName label={m.nav_more()} spoken={badgeLabel(MORE, m.nav_more(), count)} />
        <UnreadBadge count={count} className="-top-1 left-[calc(50%+4px)]" />
      </MenuTrigger>
      <MenuContent side="top" align="end">
        <MenuLabel>{session?.username ?? ""}</MenuLabel>
        <StorageSummary />
        <MenuSeparator />
        <MenuItem onSelect={openSearch}>
          <Search size={16} /> {m.search_all_open()}
        </MenuItem>
        {moreItems.map(({ to, label, icon: Icon }) => (
          <MenuItem key={to} asChild>
            <Link to={to} className="text-fg no-underline">
              <Icon size={16} />{" "}
              <AppName label={label()} spoken={badgeLabel(to, label(), countOf(to))} />
              {countOf(to) > 0 ? (
                <span aria-hidden="true" className="ml-auto font-mono text-[11px] text-muted">
                  {countOf(to)}
                </span>
              ) : null}
            </Link>
          </MenuItem>
        ))}
        <MenuItem asChild>
          <Link to="/settings" search={{}} className="text-fg no-underline">
            <Settings size={16} /> {m.nav_settings()}
          </Link>
        </MenuItem>
        <TourItem user={session?.username ?? ""} />
        <MenuSeparator />
        <MenuItem onSelect={logout}>
          <LogOut size={16} /> {m.logout()}
        </MenuItem>
        <MenuSeparator />
        <MenuVersion />
      </MenuContent>
    </MenuRoot>
  );
};

/**
 * The tab bar of the phone views; each list screen places it at its bottom. Which apps it shows
 * is chosen under Einstellungen → Darstellung (per device).
 */
export const ShellTabBar = () => {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const badges = useAppBadges();
  const items = useTabItems();
  return (
    <nav
      aria-label="Apps"
      className="flex shrink-0 justify-around border-t border-border bg-bg px-3 pt-2 safe-bottom md:hidden"
    >
      {items.map(({ to, label, icon: Icon }) => {
        const active = pathname.startsWith(to);
        const count = badges[to] ?? 0;
        return (
          <Link
            key={to}
            to={to}
            data-tour={appTarget(to)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex w-16 flex-col items-center gap-1 text-[11px] no-underline",
              active ? "font-medium text-fg" : "text-muted",
            )}
          >
            <Icon size={24} />
            <AppName label={label()} spoken={badgeLabel(to, label(), count)} />
            <UnreadBadge count={count} className="-top-1 left-[calc(50%+4px)]" />
          </Link>
        );
      })}
      <MoreMenu badges={badges} />
    </nav>
  );
};
