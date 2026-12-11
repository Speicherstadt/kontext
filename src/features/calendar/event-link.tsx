/**
 * The link behind an event in the views: it opens the event, with its right-click menu
 * (event-menu.tsx); a birthday opens the contact and leaves the right-click to the browser.
 */
import { Link } from "@tanstack/react-router";
import type { CSSProperties, ReactNode } from "react";
import { isBirthday } from "@/lib/birthdays";
import type { CalendarEvent } from "@/lib/jscalendar";
import { EventMenu } from "./event-menu";
import { eventSearch } from "./queries";

type Props = {
  event: CalendarEvent;
  className?: string;
  style?: CSSProperties;
  draggable?: boolean;
  children: ReactNode;
};

export const EventLink = ({ event, ...props }: Props) =>
  isBirthday(event) ? (
    <Link
      to="/contacts"
      search={{ id: event.contact.id, account: event.contact.accountId }}
      {...props}
    />
  ) : (
    <EventMenu event={event}>
      <Link to="/calendar" search={(prev) => ({ ...prev, ...eventSearch(event) })} {...props} />
    </EventMenu>
  );
