/** Die Ungelesenen im Kopf der Mail-Liste (list-frame.tsx). */
import { m } from "@/paraglide/messages";

/**
 * „3 ungelesen“, am Handy nur die Zahl als Abzeichen: Neben den Knöpfen passt dort sonst der Titel
 * nicht ganz (#598). Vorgelesen wird überall der ganze Text.
 */
export const UnreadCount = ({ count }: { count: number }) =>
  count > 0 ? (
    <>
      <span className="text-[12px] text-muted max-md:sr-only">
        {m.mail_unread_count({ count })}
      </span>
      <span
        aria-hidden="true"
        className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-subtle px-1.5 text-[11px] font-medium text-muted md:hidden"
      >
        {count > 99 ? "99+" : count}
      </span>
    </>
  ) : null;
