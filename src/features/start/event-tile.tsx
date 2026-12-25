/** „Termine heute“: was heute noch läuft oder kommt, und Einladungen, die auf Antwort warten. */
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/cn";
import {
  addDays,
  attendees,
  type CalendarEvent,
  dateKey,
  eventTitle,
  locationName,
  participantEmail,
  toLocal,
} from "@/lib/jscalendar";
import { TILE_ROWS, withInvitations } from "@/lib/start-day";
import { m } from "@/paraglide/messages";
import { calendarColor } from "../calendar/event-style";
import { eventSearch } from "../calendar/queries";
import { dayFormat } from "../notifications/bell-parts";
import type { FeedEvent } from "../notifications/feed";
import { ROW, RowIcon, RowText, type SourceState, Tile } from "./tile";

const clock = (date: Date) => toLocal(date).slice(11, 16);

/** „10:00–11:00“, „Ganztägig“, „bis 11:30“ (begann gestern), „22:00“ (endet morgen). */
const todayTime = ({ start, end, event }: FeedEvent, today: string): string => {
  const lastDay = dateKey(new Date(end.getTime() - 1));
  if (event.showWithoutTime || (dateKey(start) < today && lastDay > today))
    return m.start_all_day();
  if (dateKey(start) < today) return m.start_until({ when: clock(end) });
  return lastDay > today ? clock(start) : `${clock(start)}–${clock(end)}`;
};

const invitationTime = ({ start, event }: FeedEvent): string =>
  event.showWithoutTime ? dayFormat.format(start) : `${dayFormat.format(start)}, ${clock(start)}`;

/** Wer eingeladen hat, mit Namen, sonst mit Adresse. */
const inviter = (event: CalendarEvent): string => {
  const address = (event.organizerCalendarAddress ?? "").replace(/^mailto:/i, "");
  const known = attendees(event).find(
    ([, person]) => participantEmail(person).toLowerCase() === address.toLowerCase(),
  );
  return known?.[1].name || address;
};

const EventRow = ({
  item,
  time,
  invitation = false,
}: {
  item: FeedEvent;
  time: string;
  invitation?: boolean;
}) => {
  const from = invitation ? inviter(item.event) : "";
  const detail = from ? m.start_from({ name: from }) : locationName(item.event);
  return (
    <li>
      <Link
        to="/calendar"
        search={{ date: dateKey(item.start), ...eventSearch(item.event) }}
        className={ROW}
      >
        <RowIcon>
          <span
            aria-hidden="true"
            style={calendarColor(item.event)}
            className={cn(
              "mt-1.5 size-2 rounded-full",
              invitation
                ? "border border-dashed border-muted"
                : "bg-(--cal) forced-colors:bg-[CanvasText]",
            )}
          />
        </RowIcon>
        <RowText>
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-medium">
              {eventTitle(item.event, m.calendar_event_private())}
            </span>
            {invitation ? (
              <span className="shrink-0 rounded-full bg-accent/10 px-1.5 text-[11px] leading-[18px] font-medium text-accent-ink">
                {m.start_invitation()}
              </span>
            ) : null}
          </span>
          <span className="flex gap-2 text-[13px] text-muted">
            <span className="shrink-0 font-mono text-[12px] leading-5">{time}</span>
            {detail ? <span className="truncate">{detail}</span> : null}
          </span>
        </RowText>
      </Link>
    </li>
  );
};

export const EventTile = ({
  today,
  events,
  invitations,
  state,
}: {
  today: string;
  events: FeedEvent[];
  invitations: FeedEvent[];
  state: SourceState;
}) => {
  const shown = withInvitations(events, invitations, TILE_ROWS);
  const open = invitations.length;
  return (
    <Tile
      title={m.start_events()}
      count={events.length}
      note={
        open
          ? open === 1
            ? m.start_invitations_one()
            : m.start_invitations({ count: open })
          : null
      }
      all={{ to: "/calendar", search: { date: today } }}
      state={state}
      empty={m.start_events_empty()}
    >
      {[
        ...shown.events.map((item) => (
          <EventRow key={item.key} item={item} time={todayTime(item, today)} />
        )),
        ...shown.invitations.map((item) => (
          <EventRow key={item.key} item={item} time={invitationTime(item)} invitation />
        )),
      ]}
    </Tile>
  );
};

/** „Nächster Termin: Mi., 16. Dez., 08:30, Heizung prüfen“, wenn sonst nichts ansteht. */
export const NextEvent = ({ item, today }: { item: FeedEvent; today: string }) => (
  <p className="m-0 text-[14px] text-muted">
    {m.start_next()}{" "}
    <Link
      to="/calendar"
      search={{ date: dateKey(item.start), ...eventSearch(item.event) }}
      className="font-medium text-fg no-underline hover:underline"
    >
      {dateKey(item.start) === addDays(today, 1) ? `${m.tasks_due_tomorrow()}, ` : ""}
      {invitationTime(item)}, {eventTitle(item.event, m.calendar_event_private())}
    </Link>
  </p>
);
