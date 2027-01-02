/**
 * Die Übersicht der Einstellungen oder der Verwaltung in Gruppen (settings-groups.ts): am Desktop die
 * Seitenleiste, am Handy die erste Ansicht. Was es auf diesem Server nicht gibt, fehlt.
 */
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { cn } from "@/lib/cn";
import { type Section, sectionTarget } from "./sections";
import type { SettingsEntry, SettingsGroup } from "./settings-groups";

const SectionLink = ({ entry, current }: { entry: SettingsEntry; current: boolean }) => {
  const { id, label, icon: Icon } = entry;
  return (
    <Link
      {...sectionTarget(id)}
      aria-current={current ? "page" : undefined}
      // Mindesthöhe statt Höhe: Ein langer Name bricht um und schiebt den nächsten Eintrag weiter.
      className={cn(
        "flex min-h-8 pointer-coarse:min-h-11 scroll-my-2 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[16px] leading-5 text-fg no-underline hover:bg-hover md:text-[14px]",
        current ? "md:bg-subtle md:font-medium" : "md:text-muted",
      )}
    >
      <Icon size={16} className="shrink-0" />
      <span className="min-w-0 flex-1">{label()}</span>
      <ChevronRight size={16} className="shrink-0 text-muted md:hidden" />
    </Link>
  );
};

const Group = ({ group, current }: { group: SettingsGroup; current: Section }) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <h2 id={id} className="m-0 px-2.5 text-[14px] font-medium md:text-[13px]">
        {group.label()}
      </h2>
      <ul aria-labelledby={id} className="m-0 flex list-none flex-col gap-px p-0">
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
  title,
  groups,
  current,
  hiddenOnPhone,
}: {
  title: string;
  groups: SettingsGroup[];
  current: Section;
  hiddenOnPhone: boolean;
}) => {
  const nav = useRef<HTMLElement>(null);
  const opened = useRef(current);
  const count = groups.flatMap(({ entries }) => entries).length;
  // Ein direkter Link kann auf einen Eintrag unter dem Rand zeigen. Wieder, wenn Einträge nachkommen
  // (die der Firma, die mit Lizenz), aber nicht nach einem Klick: Dann bleibt die Übersicht stehen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: nur, wenn sich die Zahl der Einträge ändert
  useLayoutEffect(() => {
    if (opened.current === current)
      nav.current?.querySelector("[aria-current='page']")?.scrollIntoView({ block: "nearest" });
  }, [count]);
  return (
    <nav
      ref={nav}
      aria-label={title}
      className={cn(
        "h-full w-full shrink-0 flex-col gap-4 border-border bg-bg px-3 py-4 md:w-sidebar md:border-r md:bg-side",
        hiddenOnPhone ? "hidden md:flex" : "flex",
      )}
    >
      <h1 className="m-0 px-2.5 text-[30px] leading-tight font-semibold md:text-[18px]">{title}</h1>
      {/* Die Gruppen sind höher als ein Handy: Sie scrollen, die Tab-Leiste bleibt. */}
      <div className="-mx-3 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3">
        {groups.map((group) => (
          <Group key={group.label()} group={group} current={current} />
        ))}
      </div>
      <div className="-mx-3 -mb-4">
        <TabBar />
      </div>
    </nav>
  );
};
