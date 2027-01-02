/** Die Tab-Leiste am Handy und ihr Menü „Mehr“. */
import { Link, useRouterState } from "@tanstack/react-router";
import { Ellipsis, LogOut, Search, Settings, ShieldUser } from "lucide-react";
import { useRef, useState } from "react";
import { useAuth } from "@/auth/auth";
import { useSession } from "@/auth/session";
import { useAdminNav, useMoreItems, useTabItems } from "@/components/shell/nav-items";
import { openSearch } from "@/components/shell/open-search";
import {
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { useAppBadges } from "@/features/notifications/app-badges";
import { StatusDialog, StatusItem } from "@/features/presence/status-dialog";
import { cn } from "@/lib/cn";
import { type AppBadges, badgeSum } from "@/lib/notifications";
import { appTarget, MORE_TARGET } from "@/lib/tour";
import { m } from "@/paraglide/messages";
import { StorageSummary } from "./account-avatar";
import { AppName, badgeLabel, UnreadBadge } from "./app-name";
import { useAppTarget } from "./app-places";
import { MenuVersion } from "./menu-version";
import { TourItem } from "./tour-item";

/** Not an app: what waits under "Mehr" is mixed, so it is "neu". */
const MORE = "more";

/** "Mehr" in the tab bar: the apps not in it, the account and signing out. */
const MoreMenu = ({ badges }: { badges: AppBadges }) => {
  const { logout } = useAuth();
  const { data: session } = useSession();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const moreItems = useMoreItems();
  const admin = useAdminNav();
  const targetOf = useAppTarget();
  const active = [...moreItems.map((entry) => entry.to), "/settings", "/admin"].some((to) =>
    pathname.startsWith(to),
  );
  // An app moved under "Mehr" keeps its badge on the phone: on "Mehr" and on its entry.
  const countOf = (to: string) => badges[to] ?? 0;
  const count = badgeSum(
    badges,
    moreItems.map(({ to }) => to),
  );
  const [statusOpen, setStatusOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <MenuRoot>
        <MenuTrigger
          ref={trigger}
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
        {/* So hoch, wie über der Tab-Leiste Platz ist: Sonst stünde „Abmelden“ halb unter dem Rand. */}
        <MenuContent
          side="top"
          align="end"
          collisionPadding={8}
          className="max-h-(--radix-dropdown-menu-content-available-height) max-w-(--radix-dropdown-menu-content-available-width)"
        >
          <MenuLabel>{session?.username ?? ""}</MenuLabel>
          <StorageSummary />
          <MenuSeparator />
          <StatusItem onOpen={() => setStatusOpen(true)} />
          <MenuItem onSelect={openSearch}>
            <Search size={16} /> {m.search_all_open()}
          </MenuItem>
          {moreItems.map(({ to, label, icon: Icon }) => (
            <MenuItem key={to} asChild>
              <Link {...targetOf(to)} className="text-fg no-underline">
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
          {admin ? (
            <MenuItem asChild>
              <Link to="/admin" search={{}} className="text-fg no-underline">
                <ShieldUser size={16} /> {m.nav_admin()}
              </Link>
            </MenuItem>
          ) : null}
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
      <StatusDialog open={statusOpen} onOpenChange={setStatusOpen} opener={trigger} />
    </>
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
  const targetOf = useAppTarget();
  return (
    <nav
      aria-label={m.nav_apps()}
      data-app-bar
      className="flex shrink-0 justify-around border-t border-border bg-bg px-3 pt-2 safe-bottom md:hidden"
    >
      {items.map(({ to, label, icon: Icon }) => {
        const active = pathname.startsWith(to);
        const count = badges[to] ?? 0;
        return (
          <Link
            key={to}
            {...targetOf(to)}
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
