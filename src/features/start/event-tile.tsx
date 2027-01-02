/** „Termine heute“: was heute noch läuft oder kommt, und Einladungen, die auf Antwort warten. */
import { Link } from "@tanstack/react-router";
import { CalendarClock } from "lucide-react";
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
import { withInvitations } from "@/lib/start-day";
import { TILE_ROWS } from "@/lib/start-tiles";
import { m } from "@/paraglide/messages";
import { calendarColor } from "../calendar/event-style";
import { eventSearch } from "../calendar/queries";
import { dayFormat } from "../notifications/bell-parts";
import type { FeedEvent } from "../notifications/feed";
import { Tile, type TileState } from "./tile";
import { FIRST_COLUMN, ROW, RowIcon, RowText } from "./tile-row";

type Person = { id: string; name: string; email: string };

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

/** Wer sonst noch dabei ist, mit Namen, sonst mit Adresse; `me` ist die eigene Konto-ID. */
const othersIn = (event: CalendarEvent, people: Person[], me: string): string[] =>
  attendees(event)
    .map(([, person]) => {
      const address = participantEmail(person);
      const colleague = people.find(({ email }) => email.toLowerCase() === address.toLowerCase());
      return { id: colleague?.id, name: person.name || colleague?.name || address };
    })
    .filter(({ id, name }) => name && id !== me)
    .map(({ name }) => name);

const EventRow = ({
  item,
  time,
  others,
  invitation = false,
}: {
  item: FeedEvent;
  time: string;
  /** Die anderen Teilnehmer; erst ab `lg` ist Platz dafür. */
  others: string[];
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
              "mt-1.5 size-2 rounded-full md:mt-0",
              invitation
                ? "border border-dashed border-muted"
                : "bg-(--cal) forced-colors:bg-[CanvasText]",
            )}
          />
        </RowIcon>
        <RowText className="grid-cols-[auto_minmax(0,1fr)]">
          <span className="col-span-2 flex min-w-0 items-center gap-2 md:flex-[3]">
            <span className="min-w-0 flex-1 truncate font-medium">
              {eventTitle(item.event, m.calendar_event_private())}
            </span>
            {invitation ? (
              <span className="shrink-0 rounded-full bg-accent/10 px-1.5 text-[11px] leading-[18px] font-medium text-accent-ink">
                {m.start_invitation()}
              </span>
            ) : null}
          </span>
          {/* Ab `md` steht die Zeit vorn: Danach liest man den Tag. */}
          <span
            className={cn(
              "font-mono text-[12px] leading-5 whitespace-nowrap text-muted md:order-first",
              FIRST_COLUMN,
            )}
          >
            {time}
          </span>
          {/* Auch leer da, damit die Spalten untereinander bleiben. */}
          <span className="min-w-0 truncate text-[13px] text-muted md:flex-[2]">{detail}</span>
          <span className="hidden min-w-0 truncate text-[13px] text-muted lg:block lg:flex-[2]">
            {others.join(", ")}
          </span>
        </RowText>
      </Link>
    </li>
  );
};

export const EventTile = ({
  today,
  me,
  people,
  events,
  invitations,
  state,
}: {
  today: string;
  me: string;
  people: Person[];
  events: FeedEvent[];
  invitations: FeedEvent[];
  state: TileState;
}) => {
  const shown = withInvitations(events, invitations, TILE_ROWS);
  const open = invitations.length;
  return (
    <Tile
      id="events"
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
          <EventRow
            key={item.key}
            item={item}
            time={todayTime(item, today)}
            others={othersIn(item.event, people, me)}
          />
        )),
        ...shown.invitations.map((item) => (
          <EventRow
            key={item.key}
            item={item}
            time={invitationTime(item)}
            others={othersIn(item.event, people, me)}
            invitation
          />
        )),
      ]}
    </Tile>
  );
};

/** „morgen“ sagt mehr als das Datum; danach Wochentag und Datum. */
const nextTime = (item: FeedEvent, today: string): string => {
  if (dateKey(item.start) !== addDays(today, 1)) return invitationTime(item);
  const tomorrow = m.tasks_due_tomorrow();
  return item.event.showWithoutTime ? tomorrow : `${tomorrow}, ${clock(item.start)}`;
};

/**
 * „Nächster Termin: Morgen, 08:30, Heizung prüfen“, wenn sonst nichts ansteht. Was nicht in die Zeile
 * passt, ist gekürzt; am Handy steht ein Zeichen statt der Worte davor.
 */
export const NextEvent = ({ item, today }: { item: FeedEvent; today: string }) => (
  <span className="flex min-w-0 items-center gap-1.5">
    <CalendarClock size={16} aria-hidden="true" className="shrink-0 md:hidden" />
    <span className="sr-only shrink-0 md:not-sr-only">{m.start_next()}</span>
    <Link
      to="/calendar"
      search={{ date: dateKey(item.start), ...eventSearch(item.event) }}
      className="tap-area flex min-w-0 font-medium text-fg no-underline hover:underline"
    >
      <span className="truncate">
        {nextTime(item, today)}, {eventTitle(item.event, m.calendar_event_private())}
      </span>
    </Link>
  </span>
);
