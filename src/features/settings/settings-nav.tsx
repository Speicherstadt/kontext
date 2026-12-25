/**
 * Die Übersicht der Einstellungen in Gruppen (settings-groups.ts): am Desktop die Seitenleiste, am
 * Handy die erste Ansicht. Was es auf diesem Server nicht gibt, fehlt.
 */
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useId } from "react";
import { useStalwartEdition } from "@/company-core/edition";
import { useIsCompanyAdmin } from "@/company-core/queries";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { useExternalAccounts } from "@/external-accounts/queries";
import { usePhone } from "@/features/phone/queries";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import {
  COMPANY_GROUPS,
  OWN_GROUPS,
  type Section,
  type SettingsEntry,
  type SettingsGroup,
} from "./settings-groups";

/** Wiederherstellen, Serverzustand, Firmenlogo und Anmeldung über das Firmenkonto. */
const ENTERPRISE_ONLY: Section[] = ["deleted", "company-health", "company-branding", "company-sso"];

/** Ob es einen Bereich auf diesem Server gibt. */
const useIsAvailable = () => {
  // Other mailboxes need the server's Stalwart key; without it the entry is left out.
  const { data: external } = useExternalAccounts();
  // Masked addresses are in every edition since Stalwart 1.1.1; their page says so where an older
  // Stalwart refuses them.
  const enterprise = useStalwartEdition() === "enterprise";
  // Telephony needs LiveKit on the server; without it the section has nothing to set.
  const phone = usePhone().enabled;
  return ({ id }: SettingsEntry) =>
    (id !== "accounts" || external !== null) &&
    (id !== "phone" || phone) &&
    (!ENTERPRISE_ONLY.includes(id) || enterprise);
};

const SectionLink = ({ entry, current }: { entry: SettingsEntry; current: boolean }) => {
  const { id, label, icon: Icon } = entry;
  return (
    <Link
      to="/settings"
      search={{ section: id }}
      aria-current={current ? "page" : undefined}
      // Mindesthöhe statt Höhe: Ein langer Name bricht um und schiebt den nächsten Eintrag weiter.
      className={cn(
        "flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[16px] leading-5 text-fg no-underline hover:bg-hover md:min-h-8 md:text-[14px]",
        current ? "md:bg-subtle md:font-medium" : "md:text-muted",
      )}
    >
      <Icon size={16} className="shrink-0" />
      <span className="min-w-0 flex-1">{label()}</span>
      <ChevronRight size={16} className="shrink-0 text-muted md:hidden" />
    </Link>
  );
};

/** Eine Gruppe mit Namen; `under` nennt die Überschrift darüber für Screenreader mit („Firma“). */
const Group = ({
  group,
  current,
  under,
}: {
  group: SettingsGroup;
  current: Section;
  under?: string;
}) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div id={id} className="px-2.5 text-[12px] font-medium text-muted">
        {group.label()}
      </div>
      <ul
        aria-labelledby={under ? `${under} ${id}` : id}
        className="m-0 flex list-none flex-col gap-px p-0"
      >
        {group.entries.map((entry) => (
          <li key={entry.id}>
            <SectionLink entry={entry} current={entry.id === current} />
          </li>
        ))}
      </ul>
    </div>
  );
};

export const SettingsNav = ({
  current,
  hiddenOnPhone,
}: {
  current: Section;
  hiddenOnPhone: boolean;
}) => {
  const admin = useIsCompanyAdmin();
  const isAvailable = useIsAvailable();
  const companyHeading = useId();
  const available = (groups: SettingsGroup[]) =>
    groups.map((group) => ({ ...group, entries: group.entries.filter(isAvailable) }));
  return (
    <nav
      aria-label={m.nav_settings()}
      className={cn(
        "h-full w-full shrink-0 flex-col gap-4 border-border bg-bg px-3 py-4 md:w-sidebar md:border-r md:bg-side",
        hiddenOnPhone ? "hidden md:flex" : "flex",
      )}
    >
      <h1 className="m-0 px-2.5 text-[30px] leading-tight font-semibold md:text-[18px]">
        {m.nav_settings()}
      </h1>
      {/* Own sections and the Firmenverwaltung are taller than a phone: they scroll, the tab bar stays. */}
      <div className="-mx-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3">
        {available(OWN_GROUPS).map((group) => (
          <Group key={group.label()} group={group} current={current} />
        ))}
        {admin ? (
          <>
            <div
              id={companyHeading}
              className="border-t border-border px-2.5 pt-4 text-[14px] font-semibold"
            >
              {m.company_heading()}
            </div>
            {available(COMPANY_GROUPS).map((group) => (
              <Group key={group.label()} group={group} current={current} under={companyHeading} />
            ))}
          </>
        ) : null}
      </div>
      <div className="-mx-3 -mb-4">
        <TabBar />
      </div>
    </nav>
  );
};
