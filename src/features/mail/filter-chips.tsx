/** "Alle / Ungelesen" and the like: each chip sets part of the search. */
import { Link } from "@tanstack/react-router";
import type { MailSearch } from "@/features/mail/search-params";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";

export const FilterChips = ({
  options,
}: {
  options: { label: string; on: boolean; set: Partial<MailSearch> }[];
}) => (
  // One line each ("Mir zugewiesen" broke in two); a narrow list scrolls the chips instead.
  <nav
    aria-label={m.mail_filter()}
    className="segments flex min-w-0 max-w-full gap-1 self-start overflow-x-auto rounded-[10px] bg-subtle p-1 [scrollbar-width:none]"
  >
    {options.map((option) => (
      <Link
        key={option.label}
        to="."
        search={(prev) => ({ ...prev, ...option.set })}
        // Sonst hält der Router „Alle“ auch bei „Ungelesen“ für aktiv und setzt aria-current selbst.
        activeOptions={{ exact: true }}
        aria-current={option.on ? "page" : undefined}
        className={cn(
          "tap-area flex h-7 pointer-coarse:h-9 shrink-0 items-center whitespace-nowrap rounded-md px-3 text-[13px] no-underline",
          option.on ? "bg-bg text-fg shadow-sm" : "text-muted hover:text-fg",
        )}
      >
        {option.label}
      </Link>
    ))}
  </nav>
);
