/**
 * Create or edit an appointment. For one date of a series the user picks whether the change is
 * for that date only (Stalwart keeps it as an override) or for the whole series. A new
 * appointment can start as a copy of another ("Duplizieren").
 */
import { type FormEvent, useRef, useState } from "react";
import { useSession } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogActions } from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { useAddressSuggestions } from "@/contacts-core/use-suggestions";
import { MeetingField } from "@/features/calls/meeting-field";
import { EventDocuments } from "@/features/documents/document-actions";
import { useShareWith } from "@/features/documents/use-share-with";
import { formatAddressInput } from "@/lib/addresses";
import { copyForm, copyToEvent } from "@/lib/event-copy";
import {
  attendeeAddresses,
  attendeeEmails,
  type EventForm,
  eventToForm,
  type FormProblem,
  formToEvent,
  isComplete,
  newEventForm,
  newEventMinutes,
  organizerFor,
  seriesStart,
  startOfForm,
  validateEventForm,
  withStart,
} from "@/lib/event-form";
import { newExternalAttendees } from "@/lib/external-hint";
import { type CalendarEvent, isInstance, toLocal } from "@/lib/jscalendar";
import { formAt, formSlot } from "@/lib/planning";
import { defaultReminder, reminderForKind } from "@/lib/reminders";
import { isFirstDate } from "@/lib/series-split";
import { withNames } from "@/lib/suggestions";
import { useExternalQuestion } from "@/mail-core/external-question";
import { RecipientField } from "@/mail-core/recipient-field";
import { m } from "@/paraglide/messages";
import { AvailabilityPanel } from "./availability-panel";
import { attendeeList } from "./availability-queries";
import { useEventMutations } from "./mutations";
import { PlaceField } from "./place-field";
import { calendarOf, calendarOption, useCalendarRefs, useMyAddresses } from "./queries";
import { ReminderFields } from "./reminder-fields";
import { RepeatFields } from "./repeat-fields";
import { ResourceField, useResourceKinds } from "./resource-field";
import { useSplitSeries } from "./split-series";
import { TimeFields } from "./time-fields";

type Scope = "this" | "following" | "series";

const PROBLEMS: Record<Exclude<FormProblem, null>, () => string> = {
  title: m.calendar_event_title_missing,
  order: m.calendar_event_end_before_start,
  repeatEnd: m.calendar_repeat_end_invalid,
};

const startOf = (form: EventForm): string =>
  form.allDay ? `${form.date}T00:00:00` : `${form.date}T${form.startTime}:00`;

/** Ein neuer Termin ab `start` (sonst heute um 9 Uhr), bis `end` oder eine Stunde lang. */
const newForm = (start?: string, end?: string): EventForm =>
  start
    ? newEventForm(`${start}:00`, newEventMinutes(`${start}:00`, end))
    : newEventForm(`${toLocal(new Date()).slice(0, 11)}09:00:00`);

type Props = {
  event?: CalendarEvent;
  /** The series of an instance. */
  series?: CalendarEvent;
  start?: string;
  /** Ende eines neuen Termins, wenn ein Zeitraum aufgezogen wurde (use-drag-create.ts). */
  end?: string;
  /** For a new appointment: the one it copies. */
  copyOf?: CalendarEvent;
  onDone: () => void;
  onCancel: () => void;
};

export const EventEditor = ({ event, series, start, end, copyOf, onDone, onCancel }: Props) => {
  const { data: session } = useSession();
  const mine = useMyAddresses();
  const { create, update } = useEventMutations();
  const split = useSplitSeries();
  const { calendars } = useCalendarRefs();
  const writable = calendars.filter((calendar) => calendar.mayWrite);
  // A copy goes into the original's calendar, when the user may write there.
  const [calendarKey, setCalendarKey] = useState(
    () => (copyOf && calendarOf(calendars, copyOf)?.key) ?? "",
  );
  const target =
    writable.find((calendar) => calendar.key === calendarKey) ??
    writable.find((calendar) => calendar.isPersonal && calendar.calendar.isDefault) ??
    writable[0];
  // Stalwart lets only the calendar's owner mark an event private (assert_privacy_allowed in
  // crates/jmap/src/calendar_event/privacy.rs): the user's own calendars and their shared
  // mailboxes' ones.
  const home = event ? calendarOf(calendars, event) : target;
  const mayBePrivate = Boolean(home?.isOwner);
  const organizer = organizerFor(event && (series ?? event), home, session?.username ?? "");
  const toast = useToast();
  const shareWith = useShareWith();
  const suggestions = useAddressSuggestions();
  const resourceKinds = useResourceKinds();
  const instance = event && isInstance(event) && series ? event : undefined;
  const [initial] = useState<EventForm>(() =>
    event
      ? // Only the organizer has a place of its own; the user stays an attendee of someone else's.
        eventToForm(event, [organizer], series)
      : copyOf
        ? copyForm(copyOf, mine)
        : newForm(start, end),
  );
  const [form, setForm] = useState(initial);
  // A new appointment takes the reminder of the calendar it goes into, until one is picked.
  const [reminderPicked, setReminderPicked] = useState(Boolean(event ?? copyOf));
  const reminder = reminderPicked ? form.reminder : defaultReminder(form.allDay, target?.calendar);
  // Its old time is in the calendar of everyone it went to; planning leaves it out there.
  const [editing] = useState(() => {
    const slot = event ? formSlot(initial) : null;
    return slot
      ? {
          ...slot,
          invited: new Set([
            ...attendeeList(initial.attendees),
            ...attendeeList(initial.resources ?? ""),
            ...mine.map((address) => address.toLowerCase()),
          ]),
        }
      : null;
  });
  // "An externe Empfänger senden?" for attendees outside the company not invited before.
  const external = useExternalQuestion("invitation");
  const [scope, setScope] = useState<Scope>("this");
  const [problem, setProblem] = useState<string | null>(null);
  // The last whole start, for when a date or time field was empty while being retyped.
  const lastStart = useRef(startOfForm(form));
  const set = (key: keyof EventForm) => (e: { target: { value: string } }) =>
    setForm((current) => {
      if (isComplete(startOfForm(current))) lastStart.current = startOfForm(current);
      // Moving the start keeps the length, like in every calendar.
      return key === "date" || key === "startTime"
        ? withStart(current, { [key]: e.target.value }, lastStart.current)
        : { ...current, [key]: e.target.value };
    });

  /**
   * One date of a series. Its privacy belongs to the whole series: Stalwart drops `privacy` from a
   * date's patch (is_forbidden_override_patch in crates/calcard/src/jscalendar/types.rs,
   * is_ignored_override_key in overrides.rs), so a changed "Privat" goes to the series.
   */
  const saveDate = async (
    date: CalendarEvent,
    whole: CalendarEvent,
    data: Record<string, unknown>,
  ) => {
    await update.mutateAsync({ event: date, patch: data });
    if (data.privacy !== (whole.privacy ?? "public")) {
      await update.mutateAsync({ event: date, id: whole.id, patch: { privacy: data.privacy } });
    }
  };

  const save = (data: Record<string, unknown>) => {
    if (!event) {
      if (!target) throw new Error(m.calendar_calendar());
      return create.mutateAsync({ event: data, calendar: target });
    }
    if (!instance) return update.mutateAsync({ event, patch: data });
    if (scope === "this") return saveDate(instance, series!, data);
    // This date and the following: a new series from here, unless it is the first date anyway.
    if (scope === "following" && !isFirstDate(series!, instance.recurrenceId!)) {
      return split.changeFollowing(instance, series!, data);
    }
    // The whole series: its start moves by what this date moved.
    return update.mutateAsync({
      event,
      id: series!.id,
      patch: { ...data, start: seriesStart(series!.start, startOf(initial), startOf(form)) },
    });
  };

  const submit = async (e?: FormEvent, toOutside = false) => {
    e?.preventDefault();
    const invalid = validateEventForm(form);
    const filled = { ...form, reminder, private: form.private && mayBePrivate };
    if (invalid) {
      setProblem(PROBLEMS[invalid]());
      return;
    }
    const outside =
      toOutside || !external.inside
        ? []
        : newExternalAttendees(
            attendeeEmails(form.attendees),
            // A copy invites everyone on it afresh, so none of them was invited before.
            event ? attendeeEmails(initial.attendees) : [],
            external.inside,
          );
    if (outside.length) {
      external.ask(outside, () => void submit(undefined, true));
      return;
    }
    const forSeries = !instance || scope !== "this";
    const by = { email: organizer };
    const data =
      copyOf && !event
        ? copyToEvent(filled, by, copyOf, resourceKinds)
        : formToEvent(
            filled,
            by,
            instance && scope !== "this" ? series : event,
            forSeries,
            resourceKinds,
          );
    try {
      await save(data);
      // The colleagues invited can open the appointment's documents.
      shareWith.event(
        attendeeEmails(form.attendees),
        form.documents.map((document) => document.id),
      );
      if (data.participants) toast.show(m.calendar_invite_sent());
      onDone();
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {instance ? (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-1.5 p-0 text-[13px] text-muted">{m.calendar_scope()}</legend>
          {(
            [
              ["this", m.calendar_scope_this()],
              ["following", m.calendar_scope_following()],
              ["series", m.calendar_scope_series()],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 text-[14px]">
              <input
                type="radio"
                name="scope"
                value={value}
                checked={scope === value}
                onChange={() => setScope(value)}
                className="size-4 accent-[var(--accent)]"
              />
              {label}
            </label>
          ))}
        </fieldset>
      ) : null}
      <Label>
        {m.calendar_event_title()}
        <Input value={form.title} onChange={set("title")} autoFocus />
      </Label>
      {!event && writable.length > 1 ? (
        <Label>
          {m.calendar_calendar()}
          <Select
            aria-label={m.calendar_calendar()}
            value={target?.key ?? ""}
            onValueChange={setCalendarKey}
            options={writable.map(calendarOption)}
            showHint
          />
        </Label>
      ) : null}
      <label className="flex items-center gap-2 text-[14px]">
        <Checkbox
          checked={form.allDay}
          onChange={(e) => {
            const allDay = e.target.checked;
            setForm((current) => ({
              ...current,
              allDay,
              reminder: reminderForKind(reminder, allDay),
            }));
          }}
        />
        {m.calendar_event_all_day()}
      </label>
      {mayBePrivate ? (
        <label className="flex items-start gap-2 text-[14px]">
          <Checkbox
            checked={form.private}
            onChange={(e) => setForm((current) => ({ ...current, private: e.target.checked }))}
            className="mt-0.5 size-4 shrink-0"
          />
          <span className="flex flex-col">
            {m.calendar_event_private()}
            <span className="text-[13px] text-muted">{m.calendar_event_private_hint()}</span>
          </span>
        </label>
      ) : null}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <TimeFields
          legend={m.calendar_event_start()}
          date={form.date}
          time={form.startTime}
          allDay={form.allDay}
          onDate={set("date")}
          onTime={set("startTime")}
        />
        <TimeFields
          legend={m.calendar_event_end()}
          date={form.endDate}
          time={form.endTime}
          allDay={form.allDay}
          onDate={set("endDate")}
          onTime={set("endTime")}
        />
      </div>
      <RecipientField
        boxed
        label={m.calendar_event_attendees()}
        placeholder={m.calendar_event_attendees_hint()}
        value={withNames(attendeeAddresses(form.attendees), suggestions)}
        onChange={(addresses) =>
          setForm((current) => ({ ...current, attendees: formatAddressInput(addresses) }))
        }
        suggestions={suggestions}
      />
      <ResourceField
        value={form.resources ?? ""}
        onChange={(resources) => setForm((current) => ({ ...current, resources }))}
      />
      <AvailabilityPanel
        form={form}
        editing={editing}
        onPick={(slot) => setForm((current) => formAt(current, slot))}
      />
      <Label>
        {m.calendar_event_show_as()}
        <Select
          value={form.showAs}
          onValueChange={(showAs) => setForm((current) => ({ ...current, showAs }))}
          options={[
            { value: "busy", label: m.calendar_event_show_busy() },
            { value: "free", label: m.calendar_event_show_free() },
          ]}
        />
      </Label>
      <ReminderFields
        value={reminder}
        allDay={form.allDay}
        onChange={(picked) => {
          setReminderPicked(true);
          setForm((current) => ({ ...current, reminder: picked }));
        }}
      />
      {!instance || scope !== "this" ? (
        <RepeatFields
          value={form.recurrence}
          onChange={(recurrence) => setForm((current) => ({ ...current, recurrence }))}
        />
      ) : null}
      <PlaceField
        value={form.location}
        onChange={(location) => setForm((current) => ({ ...current, location }))}
      />
      <MeetingField
        meeting={form.meeting}
        description={form.description}
        onChange={(meeting, description) =>
          setForm((current) => ({ ...current, meeting, description }))
        }
      />
      <Label>
        {m.calendar_event_notes()}
        <Textarea value={form.description} onChange={set("description")} />
      </Label>
      <EventDocuments
        documents={form.documents}
        onChange={(documents) => setForm((current) => ({ ...current, documents }))}
      />
      {problem ? (
        <p role="alert" className="m-0 text-[13px] text-danger">
          {problem}
        </p>
      ) : null}
      <DialogActions>
        <Button variant="ghost" onClick={onCancel}>
          {m.calendar_event_cancel()}
        </Button>
        <Button type="submit" variant="primary" disabled={create.isPending || update.isPending}>
          {m.calendar_event_save()}
        </Button>
      </DialogActions>
      {external.dialog}
    </form>
  );
};
