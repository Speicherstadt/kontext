/** Titel und Ungelesene im Kopf der Mail-Liste (list-frame.tsx). */
import type { ReactNode } from "react";
import { m } from "@/paraglide/messages";

/** Am Handy nur die Zahl; vorgelesen wird stattdessen `UnreadText`. */
const UnreadBadge = ({ count }: { count: number }) =>
  count > 0 ? (
    <span
      aria-hidden="true"
      className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-subtle px-1.5 text-[11px] font-medium text-muted md:hidden"
    >
      {count > 99 ? "99+" : count}
    </span>
  ) : null;

/**
 * „3 ungelesen“ neben den Knöpfen. Am Handy passt der Titel sonst nicht ganz (#598): Dort steht die
 * Zahl als Abzeichen am Titel, der Text bleibt für Screenreader.
 */
export const UnreadText = ({ count }: { count: number }) =>
  count > 0 ? (
    <span className="text-[12px] text-muted max-md:sr-only">{m.mail_unread_count({ count })}</span>
  ) : null;

type Props = { title: string; subtitle?: ReactNode; unread: number };

export const ListHeading = ({ title, subtitle, unread }: Props) => (
  <div className="flex min-w-0 items-center gap-2">
    <h1 className="m-0 truncate text-[30px] leading-tight font-semibold md:text-[18px]">
      {title}
      {subtitle ? (
        <span className="ml-2 text-[16px] font-normal text-muted md:text-[13px]">{subtitle}</span>
      ) : null}
    </h1>
    <UnreadBadge count={unread} />
  </div>
);
