/** An app's name and its badge in the rail and the tab bar: what waits there. */
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";

/** Hidden from screen readers: the app's name already says the count (`AppName`). */
export const UnreadBadge = ({ count, className }: { count: number; className?: string }) =>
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
export const badgeLabel = (to: string, label: string, count: number) => {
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
export const AppName = ({ label, spoken }: { label: string; spoken: string }) => (
  <>
    <span aria-hidden="true">{label}</span>
    <span className="sr-only">{spoken}</span>
  </>
);
