/** The frame of every logged-in page: the app rail on the left (desktop), the page beside it. */
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Keyboard, LogOut, Phone, Search, Settings, ShieldUser } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "@/auth/auth";
import { useSession } from "@/auth/session";
import { useIsCompanyAdmin } from "@/company-core/queries";
import {
  NavFactsProvider,
  useAdminNav,
  useNavItems,
  usePhoneNav,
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
import { useMediaQuery } from "@/components/use-media-query";
import { useShortcuts } from "@/components/use-shortcuts";
import { useVisibleHeight } from "@/components/use-visible-height";
import { useMe } from "@/directory/queries";
import { useFrameState } from "@/features/documents/frame-store";
import { useDocumentsUrl } from "@/features/documents/queries";
import { useAppBadges } from "@/features/notifications/app-badges";
import { OfflineBar } from "@/features/offline/offline-bar";
import { usePhone } from "@/features/phone/queries";
import { usePresence } from "@/features/presence/queries";
import { StatusItems } from "@/features/presence/status-items";
import { GlobalSearch } from "@/features/search/global-search";
import { Tour } from "@/features/tour/tour";
import { cn } from "@/lib/cn";
import type { AppBadges } from "@/lib/notifications";
import { presenceText } from "@/lib/presence";
import { appTarget } from "@/lib/tour";
import { m } from "@/paraglide/messages";
import { AccountAvatar, StorageSummary, storageText, useOwnQuota } from "./account-avatar";
import { badgeLabel, UnreadBadge } from "./app-name";
import { useAppTarget, useRememberPlaces } from "./app-places";
import { MenuVersion } from "./menu-version";
import { SkipToContent } from "./skip-to-content";
import { ShellTabBar } from "./tab-bar";
import { TourItem } from "./tour-item";

const UserMenu = () => {
  const { logout } = useAuth();
  const { data: session } = useSession();
  const name = session?.username ?? "";
  const quota = useOwnQuota();
  const presence = usePresence(useMe());
  const hint = [
    presence && m.presence_own({ status: presenceText(presence, new Date()) }),
    quota && storageText(quota),
  ].filter(Boolean);
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <Tooltip label={hint.join(" · ") || undefined} side="right">
          <button
            type="button"
            aria-label={name}
            className="tap-area flex items-center justify-center rounded-full outline-offset-2"
          >
            <AccountAvatar name={name} size={30} />
          </button>
        </Tooltip>
      </MenuTrigger>
      <MenuContent side="right" align="end">
        <MenuLabel>{name}</MenuLabel>
        <StorageSummary />
        <MenuSeparator />
        <StatusItems />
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

/**
 * Bei Touch 44 px (DESIGN.md, „Tippziele“), auch im flachen Fenster: Dort scrollt die Leiste.
 * Der Fokusring liegt über dem Nachbarn, sonst verdeckte ihn der offene Bereich darunter.
 */
const railEntry =
  "flex size-10 pointer-coarse:size-11 pointer-coarse:shrink-0 items-center justify-center rounded-[10px] hover:bg-hover focus-visible:z-10";

export const railButton = (active: boolean) =>
  cn(railEntry, active ? "bg-subtle text-fg" : "text-muted hover:text-fg");

/** The rail's name of an app, with what waits there. */
const railLabel = (to: string, label: string, badges: AppBadges, unsavedDocuments: boolean) =>
  to === "/documents" && unsavedDocuments
    ? m.nav_documents_unsaved()
    : badgeLabel(to, label, badges[to] ?? 0);

/**
 * Solange unten etwas folgt, blendet die Leiste dort aus: Die Einträge enden je nach Höhe genau am Rand und
 * sähen sonst vollständig aus. Der Streifen hat am Ende eigenen Platz, sonst verdeckte er das Benutzermenü.
 */
const railFade =
  "flat-touch:scroll-pb-10 flat-touch:pb-0 flat-touch:after:pointer-events-none flat-touch:after:sticky flat-touch:after:bottom-0 flat-touch:after:h-10 flat-touch:after:w-full flat-touch:after:shrink-0 flat-touch:after:bg-linear-to-t flat-touch:after:from-side flat-touch:after:to-transparent";

/**
 * Holt den offenen Bereich ins Bild, auch wenn sein Eintrag (Telefon, Verwaltung) erst nachkommt oder die
 * Leiste erst nach dem Drehen ins Querformat da ist.
 */
const useOpenEntryInView = (pathname: string, entries: number) => {
  const rail = useRef<HTMLElement>(null);
  const app = pathname.split("/")[1];
  const shown = useMediaQuery("(min-width: 768px)");
  // biome-ignore lint/correctness/useExhaustiveDependencies: nur bei einem anderen Bereich, neuen Einträgen oder einer neuen Leiste
  useLayoutEffect(() => {
    rail.current?.querySelector("[aria-current='page']")?.scrollIntoView({ block: "nearest" });
  }, [app, entries, shown]);
  return rail;
};

const Rail = ({ onHelp, bell }: { onHelp: () => void; bell: ReactNode }) => {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const badges = useAppBadges();
  const targetOf = useAppTarget();
  const phone = usePhoneNav();
  const admin = useAdminNav();
  const { unsaved } = useFrameState();
  const items = useNavItems();
  const rail = useOpenEntryInView(pathname, items.length + Number(phone) + Number(admin));
  return (
    <nav
      ref={rail}
      aria-label={m.nav_apps()}
      data-app-bar
      // Im flachen Fenster scrollt die Leiste; mit der Maus werden die Einträge vorher niedriger.
      className={cn(
        "flex h-full flex-col items-center gap-1.5 pointer-coarse:gap-0.5 scroll-py-2 overflow-y-auto overscroll-contain border-r border-border bg-side py-3.5",
        railFade,
      )}
    >
      <div
        aria-hidden="true"
        className="mb-3.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-[13px] font-semibold text-onprimary"
      >
        K
      </div>
      {items.map(({ to, label, icon: Icon }) => {
        const active = pathname.startsWith(to);
        return (
          <Tooltip key={to} label={label()} side="right">
            <Link
              {...targetOf(to)}
              data-tour={appTarget(to)}
              aria-label={railLabel(to, label(), badges, unsaved)}
              aria-current={active ? "page" : undefined}
              className={cn("relative", railEntry, active ? "bg-subtle text-fg" : "text-muted")}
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
      <div className="flex-1 pointer-coarse:min-h-2.5" />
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
      {admin ? (
        <Tooltip label={m.nav_admin()} side="right">
          <Link
            to="/admin"
            search={{}}
            aria-label={m.nav_admin()}
            aria-current={pathname.startsWith("/admin") ? "page" : undefined}
            className={railButton(pathname.startsWith("/admin"))}
          >
            <ShieldUser size={20} />
          </Link>
        </Tooltip>
      ) : null}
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
 * `bell`: the notifications (features/notifications), placed in the rail by the route; `notice`: what
 * the whole company should know, across the top.
 */
type ShellProps = { children: ReactNode; bell?: ReactNode; notice?: ReactNode };

export const AppShell = ({ children, bell, notice }: ShellProps) => {
  const { enabled, allowed } = usePhone();
  const admin = useIsCompanyAdmin();
  const facts = { documents: Boolean(useDocumentsUrl()), phone: enabled && allowed, admin };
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
  useRememberPlaces();
  const navigate = useNavigate();
  const [help, setHelp] = useState(false);
  // "?" shows all shortcuts, 0 opens the start page, 1–6 switch between the apps.
  const items = useNavItems();
  const targetOf = useAppTarget();
  useShortcuts(
    {
      "?": () => setHelp(true),
      ...Object.fromEntries(
        items.map(({ to }, index) => [String(index), () => void navigate(targetOf(to))]),
      ),
    },
    { onCheckbox: true },
  );
  return (
    <div className="flex h-[var(--app-height,100dvh)] flex-col overflow-hidden bg-bg text-fg safe-top md:pt-0">
      <SkipToContent />
      <OfflineBar />
      {notice}
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-[60px] shrink-0 [container-type:size] md:block">
          <Rail onHelp={() => setHelp(true)} bell={bell} />
        </div>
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
