/**
 * An appointment as the dialog shows it: when, where, who, its documents, the answer buttons,
 * a task about it, delete.
 */
import {
  CalendarDays,
  ChevronDown,
  Copy,
  ListChecks,
  Lock,
  MapPin,
  Repeat,
  Users,
  Video,
} from "lucide-react";
import { useRef, useState } from "react";
import { ForeignLink, ForeignLinkGuard } from "@/components/foreign-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { DialogActions } from "@/components/ui/dialog";
import { MenuContent, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { ItemLink, LinkIcon } from "@/features/links/item-link";
import { cn } from "@/lib/cn";
import { DOCUMENTS_ACCOUNT, documentsOfLinks } from "@/lib/document-links";
import {
  attendees,
  type CalendarEvent,
  eventTimes,
  isOrganizer,
  isPrivate,
  locationName,
  meetingLink,
  type Participant,
  participantEmail,
  toLocal,
} from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import { mapsUrl } from "@/lib/maps";
import { participationLabel } from "@/lib/participation";
import { describeRecurrence } from "@/lib/recurrence";
import { m } from "@/paraglide/messages";
import { TaskDialog, type TaskStart } from "../tasks/task-dialog";
import { CollapsedNotes } from "./collapsed-notes";
import { useEventActions } from "./event-actions";
import { SeriesDeleteItems } from "./event-menu";
import { EventNotes } from "./event-notes";
import { calendarLabel } from "./queries";

const longDay = new Intl.DateTimeFormat(LOCALE, {
  timeZone: "Europe/Berlin",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/**
 * Das Wort neben dem Namen. Steht der Organisator nicht unter den ATTENDEE, führt Stalwart ihn
 * ohne Status auf (crates/calcard/src/jscalendar/import/convert.rs); auf seine Antwort wartet
 * niemand.
 */
const participantWord = (event: CalendarEvent, person: Participant): string =>
  event.organizerCalendarAddress &&
  !person.participationStatus &&
  isOrganizer(event, [participantEmail(person)])
    ? m.invitation_organizer()
    : participationLabel(person.participationStatus);

/**
 * „Beitreten“ nennt keine Adresse, und der Termin kann von außen kommen: geprüft wie ein Link in
 * einer Mail. Ein auffälliger ist kein gefüllter Knopf, damit die Linie darunter lesbar bleibt.
 */
const MeetingRow = ({ href }: { href: string }) => {
  const row = useRef<HTMLDivElement>(null);
  return (
    <div ref={row} className="flex items-center gap-3 text-[14px]">
      <Video size={16} className="shrink-0 text-muted" />
      <span className="flex-1">{m.meeting_label()}</span>
      <ForeignLink
        href={href}
        className={cn(
          buttonVariants({ variant: "primary", size: "sm" }),
          "data-kontext-warning:border data-kontext-warning:border-border data-kontext-warning:bg-transparent data-kontext-warning:text-fg",
        )}
      >
        {m.meeting_join()}
      </ForeignLink>
      <ForeignLinkGuard root={row} />
    </div>
  );
};

type Props = {
  event: CalendarEvent;
  series: CalendarEvent | undefined;
  onEdit: () => void;
  /** Opens the editor with a copy; also for appointments the user may only read. */
  onDuplicate: () => void;
  onDone: () => void;
};

export const EventDetails = ({ event, series, onEdit, onDuplicate, onDone }: Props) => {
  const documents = documentsOfLinks(event.links);
  const actions = useEventActions(event, series, onDone);
  const { calendar, calendars, invited } = actions;
  const { start, end, allDay } = eventTimes(event);
  const people = attendees(event);
  const repeats = describeRecurrence((series ?? event).recurrenceRule);
  const place = locationName(event);
  const inMaps = mapsUrl(place, navigator.userAgent);
  const [task, setTask] = useState<TaskStart | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3 text-[14px]">
        <CalendarDays size={16} className="mt-0.5 shrink-0 text-muted" />
        <span>
          {longDay.format(start)}
          {allDay
            ? ` · ${m.calendar_all_day()}`
            : `, ${toLocal(start).slice(11, 16)}–${toLocal(end).slice(11, 16)}`}
        </span>
      </div>
      {calendar && calendars.length > 1 ? (
        <div className="flex items-start gap-3 text-[14px]">
          <span
            aria-hidden="true"
            className="mx-[3px] mt-[5px] size-2.5 shrink-0 rounded-full"
            style={{ background: calendar.color }}
          />
          <span className="flex flex-col">
            <span>
              {m.calendar_in({
                name: calendarLabel(calendar),
              })}
            </span>
            {!calendar.mayWrite ? (
              <span className="text-[13px] text-muted">
                {m.calendar_read_only({ owner: calendar.owner })}
              </span>
            ) : null}
          </span>
        </div>
      ) : null}
      {isPrivate(event) && event.title ? (
        <div className="flex items-start gap-3 text-[14px]">
          <Lock size={16} className="mt-0.5 shrink-0 text-muted" />
          <span>{m.calendar_event_private()}</span>
        </div>
      ) : null}
      {repeats ? (
        <div className="flex items-start gap-3 text-[14px]">
          <Repeat size={16} className="mt-0.5 shrink-0 text-muted" />
          <span>{repeats}</span>
        </div>
      ) : null}
      {place ? (
        <div className="flex items-start gap-3 text-[14px]">
          <MapPin size={16} className="mt-0.5 shrink-0 text-muted" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="break-words">{place}</span>
            {inMaps ? (
              <a
                href={inMaps}
                target="_blank"
                rel="noopener noreferrer"
                className="tap-area text-[13px] text-accent hover:underline"
              >
                {m.calendar_open_in_maps()}
              </a>
            ) : null}
          </span>
        </div>
      ) : null}
      {meetingLink(event) ? <MeetingRow href={meetingLink(event)} /> : null}
      {people.length > 0 ? (
        <div className="flex items-start gap-3 text-[14px]">
          <Users size={16} className="mt-0.5 shrink-0 text-muted" />
          <ul
            aria-label={m.calendar_event_attendees()}
            className="m-0 flex list-none flex-col gap-1 p-0"
          >
            {people.map(([id, person]) => (
              <li key={id} className="flex gap-2">
                <span>{person.name || participantEmail(person)}</span>
                <span className="text-muted">{participantWord(event, person)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <CollapsedNotes>
        <EventNotes event={event} className="text-[14px] text-muted" />
      </CollapsedNotes>
      {documents.length ? (
        <ul aria-label={m.documents_linked()} className="m-0 flex list-none flex-col gap-1.5 p-0">
          {documents.map((document) => (
            <li key={document.id}>
              <ItemLink
                item={{ kind: "document", accountId: DOCUMENTS_ACCOUNT, ref: document.id }}
                className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-[14px] text-fg no-underline hover:bg-hover"
              >
                <LinkIcon kind="document" size={14} />
                <span className="truncate">{document.name}</span>
              </ItemLink>
            </li>
          ))}
        </ul>
      ) : null}
      {invited ? (
        <fieldset aria-label={m.calendar_answer()} className="m-0 flex gap-2 border-0 p-0">
          {(
            [
              ["accepted", m.calendar_accept()],
              ["tentative", m.calendar_tentative()],
              ["declined", m.calendar_decline()],
            ] as const
          ).map(([status, label]) => (
            <Button
              key={status}
              variant={invited[1].participationStatus === status ? "primary" : "outline"}
              aria-pressed={invited[1].participationStatus === status}
              className="flex-1"
              onClick={() => void actions.answer(status)}
            >
              {label}
            </Button>
          ))}
        </fieldset>
      ) : null}
      <DialogActions leading={actions.deletion ? <DeleteButton actions={actions} /> : null}>
        {actions.taskStart ? (
          <Button
            variant="outline"
            aria-label={m.calendar_task_for_event()}
            title={m.calendar_task_for_event()}
            onClick={() => setTask(actions.taskStart!)}
          >
            <ListChecks size={14} />
            {/* Am Desktop kurz, damit alle Aktionen in eine Reihe passen; am Handy sind es zwei. */}
            <span className="md:hidden">{m.calendar_task_for_event()}</span>
            <span className="max-md:hidden">{m.calendar_task()}</span>
          </Button>
        ) : null}
        {actions.mayDuplicate ? (
          <Button variant="outline" onClick={onDuplicate}>
            <Copy size={14} />
            {m.calendar_duplicate()}
          </Button>
        ) : null}
        {actions.editable ? (
          <Button variant="primary" onClick={onEdit}>
            {m.contacts_edit()}
          </Button>
        ) : null}
      </DialogActions>
      {task ? <TaskDialog starts={[task]} onClose={() => setTask(null)} /> : null}
    </div>
  );
};

/** Löschen wie im Rechtsklick-Menü, ohne Rückfrage; an einer Serie öffnet der Knopf die Auswahl. */
const DeleteButton = ({ actions }: { actions: ReturnType<typeof useEventActions> }) =>
  actions.deletion === "single" ? (
    <Button
      variant="danger"
      aria-label={m.calendar_event_delete()}
      onClick={() => void actions.removeOne()}
    >
      {m.calendar_delete_menu()}
    </Button>
  ) : actions.deletion === "series" ? (
    <MenuRoot>
      <MenuTrigger asChild>
        <Button variant="danger">
          {m.calendar_delete_menu()}
          <ChevronDown size={14} />
        </Button>
      </MenuTrigger>
      <MenuContent align="start" aria-label={m.calendar_delete_menu()}>
        <SeriesDeleteItems actions={actions} />
      </MenuContent>
    </MenuRoot>
  ) : null;
