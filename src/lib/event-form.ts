/** The event editor's form and the JSCalendar properties it becomes (RFC 8984). */

import type { EmailAddress } from "@/model/jmap";
import { parseAddresses } from "./addresses";
import { documentsOfLinks, type LinkedDocument, withDocuments } from "./document-links";
import { descriptionText, savedDescription } from "./event-description";
import {
  attendees,
  type CalendarEvent,
  eventTimes,
  fromLocal,
  isMeetingLink,
  isPrivate,
  localDiff,
  locationName,
  meetingLink,
  ownsEvent,
  participantEmail,
  shiftLocal,
  toDuration,
  toLocal,
  ZONE,
} from "./jscalendar";
import { intlZone } from "./local-time";
import { fromRecurrenceRule, NO_REPEAT, type RepeatForm, toRecurrenceRule } from "./recurrence";
import { alertsOf, defaultReminder, type ReminderChoice, reminderOf } from "./reminders";

export type EventForm = {
  title: string;
  date: string;
  startTime: string;
  endDate: string;
  endTime: string;
  allDay: boolean;
  location: string;
  /** The link of the event's Kontext video meeting, or "". */
  meeting: string;
  attendees: string;
  /** Eingeladene Räume und Geräte (RFC 8984 §4.4.6 kind "location" / "resource"). */
  resources?: string;
  /** Whether the time counts as busy for colleagues planning a meeting (RFC 8984 freeBusyStatus). */
  showAs: "busy" | "free";
  /** Whether people the calendar is shared with see only the time (RFC 8984 privacy). */
  private: boolean;
  description: string;
  /** How the event repeats; null for a rule the form cannot show, which is kept as it is. */
  recurrence: RepeatForm | null;
  /** When and how it reminds; "kept" for alerts the form cannot show, which stay as they are. */
  reminder: ReminderChoice;
  /** Files of Dokumente that belong to it, kept as its links. */
  documents: LinkedDocument[];
};

const isResourceParticipant = (kind: string | undefined): boolean =>
  kind === "location" || kind === "resource";

/** `series` is the base event of an instance; its rule is what the form shows. */
export const eventToForm = (
  event: CalendarEvent,
  myAddresses: string[],
  series?: CalendarEvent,
): EventForm => {
  const { start, end, allDay } = eventTimes(event);
  const startLocal = toLocal(start);
  const endLocal = toLocal(allDay ? new Date(end.getTime() - 1) : end);
  const mine = new Set(myAddresses.map((a) => a.toLowerCase()));
  const all = attendees(event).filter(([, p]) => {
    const email = participantEmail(p);
    return email && !mine.has(email.toLowerCase());
  });
  return {
    title: event.title ?? "",
    date: startLocal.slice(0, 10),
    startTime: startLocal.slice(11, 16),
    endDate: endLocal.slice(0, 10),
    endTime: endLocal.slice(11, 16),
    allDay,
    location: locationName(event),
    meeting: meetingLink(event),
    attendees: all
      .filter(([, p]) => !isResourceParticipant(p.kind))
      .map(([, p]) => participantEmail(p))
      .join(", "),
    resources: all
      .filter(([, p]) => isResourceParticipant(p.kind))
      .map(([, p]) => participantEmail(p))
      .join(", "),
    showAs: event.freeBusyStatus === "free" ? "free" : "busy",
    private: isPrivate(event),
    description: descriptionText(event),
    recurrence: fromRecurrenceRule((series ?? event).recurrenceRule),
    reminder: reminderOf(event.alerts),
    documents: documentsOfLinks(event.links),
  };
};

/**
 * Die Länge eines neuen Termins in Minuten: bis zum Ende, das die Adresse mitbringt (ein in der
 * Zeitleiste aufgezogener Zeitraum, YYYY-MM-DDTHH:MM), sonst eine Stunde. Gemessen wird die echte
 * Zeit, weil newEventForm sie auf den Beginn rechnet; so endet er auch am Tag der Zeitumstellung
 * an der Zeile, bis zu der gezogen wurde.
 */
export const newEventMinutes = (startLocal: string, endLocal?: string): number => {
  const minutes = endLocal
    ? (fromLocal(`${endLocal}:00`).getTime() - fromLocal(startLocal).getTime()) / 60_000
    : 0;
  return minutes > 0 ? minutes : 60;
};

export const newEventForm = (startLocal: string, minutes = 60): EventForm => {
  const start = fromLocal(startLocal);
  const end = toLocal(new Date(start.getTime() + minutes * 60_000));
  return {
    title: "",
    date: startLocal.slice(0, 10),
    startTime: startLocal.slice(11, 16),
    endDate: end.slice(0, 10),
    endTime: end.slice(11, 16),
    allDay: false,
    location: "",
    meeting: "",
    attendees: "",
    resources: "",
    showAs: "busy",
    private: false,
    description: "",
    recurrence: NO_REPEAT,
    reminder: defaultReminder(false),
    documents: [],
  };
};

/**
 * Ein neuer Termin aus der Adresse des Kalenders (YYYY-MM-DDTHH:MM): ab `start`, sonst heute um
 * 9 Uhr, bis `end` oder eine Stunde lang.
 */
export const newEventFormAt = (start?: string, end?: string): EventForm =>
  start
    ? newEventForm(`${start}:00`, newEventMinutes(`${start}:00`, end))
    : newEventForm(`${toLocal(new Date()).slice(0, 11)}09:00:00`);

/** The form's start as a local date-time ("2026-10-31T17:30"). */
export const startOfForm = (form: EventForm): string => `${form.date}T${form.startTime}`;

/** Whether a local date-time is whole, not missing a date or time still being typed. */
export const isComplete = (local: string): boolean => !Number.isNaN(Date.parse(`${local}Z`));

/**
 * The form with a new start date or time; the end moves along so the length stays, as in Google
 * and Apple Calendar. An end that was not after the start gives the new start an hour. A date or
 * time field reports "" while a part of it is being retyped: then only the field changes, and the
 * next complete start measures the length from `lastStart`, the start before it was cleared.
 */
export const withStart = (
  form: EventForm,
  change: Partial<Pick<EventForm, "date" | "startTime">>,
  lastStart = startOfForm(form),
): EventForm => {
  const next = { ...form, ...change };
  const before = isComplete(startOfForm(form)) ? startOfForm(form) : lastStart;
  const after = startOfForm(next);
  const end = `${form.endDate}T${form.endTime}`;
  if (![before, after, end].every(isComplete)) return next;
  const length = localDiff(before, end);
  const moved = shiftLocal(after, length > 0 ? length : 60);
  return { ...next, endDate: moved.slice(0, 10), endTime: moved.slice(11, 16) };
};

/** The addresses in the attendee field ("Anna Weber <a@x.de>, b@x.de"). */
export const attendeeAddresses = (text: string): EmailAddress[] => parseAddresses(text).addresses;

export const attendeeEmails = (text: string): string[] =>
  attendeeAddresses(text).map((address) => address.email);

export type FormProblem = "title" | "order" | "repeatEnd" | null;

export const validateEventForm = (form: EventForm): FormProblem => {
  if (!form.title.trim()) return "title";
  const start = form.allDay ? form.date : `${form.date}T${form.startTime}`;
  const end = form.allDay ? form.endDate : `${form.endDate}T${form.endTime}`;
  if (end < start) return "order";
  const repeat = form.recurrence;
  if (repeat && repeat.repeat !== "none" && repeat.repeatEnd === "until")
    return repeat.repeatUntil && repeat.repeatUntil >= form.date ? null : "repeatEnd";
  return null;
};

/**
 * Who invites. An event keeps its organizer. A new one in a shared mailbox's calendar invites as
 * the mailbox, so the answers go to info@ and not to the colleague who typed it: Stalwart
 * schedules an event with the addresses of the account it is in (`account_info.addresses()` in
 * crates/jmap/src/calendar_event/set.rs), and the members send as the mailbox. JMAP's
 * ParticipantIdentity cannot name info@: Stalwart lists and changes only the user's own addresses
 * there (crates/jmap/src/participant_identity/get.rs reads `access_token.account_id()`, set.rs
 * refuses another account). Otherwise the user.
 */
export const organizerFor = (
  existing: Pick<CalendarEvent, "organizerCalendarAddress"> | undefined,
  calendar: { isPersonal: boolean; isOwner: boolean; ownerEmail: string } | undefined,
  me: string,
): string => {
  const kept = existing?.organizerCalendarAddress?.replace(/^mailto:/i, "");
  if (kept) return kept;
  return calendar && !calendar.isPersonal && calendar.isOwner ? calendar.ownerEmail : me;
};

/**
 * The JSCalendar properties for a form. Attendees get a participant each, the organizer one of
 * its own (organizerFor), never twice.
 */
export const formToEvent = (
  form: EventForm,
  organizer: { email: string; name?: string },
  existing?: CalendarEvent,
  /** False when only one instance of a series changes: its rule stays with the series. */
  withRecurrence = true,
  resourceKinds: Record<string, "location" | "resource"> = {},
): Record<string, unknown> => {
  const startLocal = form.allDay ? `${form.date}T00:00:00` : `${form.date}T${form.startTime}:00`;
  const minutes = form.allDay
    ? Math.max(1, Math.round((Date.parse(form.endDate) - Date.parse(form.date)) / 86_400_000) + 1) *
      1440
    : // On the wall clock, the way Stalwart reads it back (see localEnd in jscalendar.ts).
      Math.max(0, localDiff(startLocal, `${form.endDate}T${form.endTime}:00`));
  const orgLower = organizer.email.toLowerCase();
  const people = attendeeEmails(form.attendees).filter((email) => email.toLowerCase() !== orgLower);
  const peopleSet = new Set(people.map((e) => e.toLowerCase()));
  const resources = attendeeEmails(form.resources ?? "").filter((email) => {
    const lower = email.toLowerCase();
    return lower !== orgLower && !peopleSet.has(lower);
  });
  const invited: { email: string; isResource: boolean; kind?: "location" | "resource" }[] = [
    ...people.map((email) => ({ email, isResource: false })),
    ...resources.map((email) => ({
      email,
      isResource: true,
      kind: resourceKinds[email.toLowerCase()],
    })),
  ];
  const previous = new Map(
    attendees(existing ?? ({} as CalendarEvent)).map(([id, p]) => [
      participantEmail(p).toLowerCase(),
      [id, p] as const,
    ]),
  );
  const [organizerId, organizerBefore] = previous.get(orgLower) ?? [];
  const participants = invited.length
    ? Object.fromEntries([
        [
          organizerId ?? "organizer",
          {
            "@type": "Participant",
            // A kept organizer (organizerFor) keeps its name and its own answer.
            name: organizer.name ?? organizerBefore?.name,
            calendarAddress: `mailto:${organizer.email}`,
            roles: { owner: true, attendee: true },
            participationStatus:
              (ownsEvent(organizerBefore) && organizerBefore?.participationStatus) || "accepted",
          },
        ],
        ...invited.map(({ email, isResource, kind }, index) => {
          const known = previous.get(email.toLowerCase());
          const knownKind = isResourceParticipant(known?.[1].kind) ? known?.[1].kind : undefined;
          const resolvedKind = isResource ? (kind ?? knownKind ?? "location") : undefined;
          return [
            known?.[0] ?? `a${index}`,
            {
              "@type": "Participant",
              calendarAddress: `mailto:${email}`,
              roles: { attendee: true },
              participationStatus: known?.[1].participationStatus ?? "needs-action",
              expectReply: true,
              ...(resolvedKind ? { kind: resolvedKind } : {}),
              ...(known?.[1].name ? { name: known[1].name } : {}),
            },
          ];
        }),
      ])
    : null;
  const alerts = alertsOf(form.reminder, existing?.alerts);
  return {
    title: form.title.trim(),
    start: startLocal,
    timeZone: form.allDay ? null : ZONE,
    showWithoutTime: form.allDay,
    duration: toDuration(minutes),
    ...savedDescription(form.description, existing),
    locations: form.location.trim()
      ? {
          [Object.keys(existing?.locations ?? {})[0] ?? "l"]: {
            "@type": "Location",
            name: form.location.trim(),
          },
        }
      : null,
    virtualLocations: withMeeting(existing?.virtualLocations, form.meeting),
    participants,
    links: withDocuments(existing?.links, form.documents),
    organizerCalendarAddress: participants ? `mailto:${organizer.email}` : null,
    freeBusyStatus: form.showAs,
    // "secret" (Outlook's confidential) stays; the form only knows private or not.
    privacy: form.private ? (existing?.privacy === "secret" ? "secret" : "private") : "public",
    ...(alerts !== undefined ? { alerts } : {}),
    ...(withRecurrence && form.recurrence
      ? { recurrenceRule: toRecurrenceRule(form.recurrence) }
      : {}),
  };
};

/**
 * The event's online places with the Kontext meeting as the form has it; other places (a Teams
 * link from an imported invitation) stay.
 */
const withMeeting = (
  existing: CalendarEvent["virtualLocations"],
  meeting: string,
): Record<string, unknown> | null => {
  const others = Object.entries(existing ?? {}).filter(
    ([, place]) => !isMeetingLink(place.uri ?? ""),
  );
  const places = Object.fromEntries([
    ...others,
    ...(meeting
      ? [
          [
            "kontext-meeting",
            {
              "@type": "VirtualLocation",
              name: "Videobesprechung",
              uri: meeting,
              features: { audio: true, video: true, screen: true },
            },
          ],
        ]
      : []),
  ]);
  return Object.keys(places).length ? places : null;
};

/**
 * The meeting's line in the notes, so guests in Outlook or Gmail find the link too (they do not
 * all show iCalendar's CONFERENCE).
 */
export const meetingNote = (url: string) => `Videobesprechung: ${url}`;

export const addMeetingNote = (description: string, url: string): string =>
  description.includes(url)
    ? description
    : [description.trimEnd(), meetingNote(url)].filter(Boolean).join("\n\n");

export const removeMeetingNote = (description: string, url: string): string =>
  description
    .split("\n")
    .filter((line) => !line.includes(url))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/**
 * Where the series starts after one of its instances was moved from `before` to `after` (local
 * date-times): by the same amount, so changing 9:00 to 10:00 on any Monday moves all Mondays.
 */
export const seriesStart = (seriesStartLocal: string, before: string, after: string): string =>
  shiftLocal(seriesStartLocal, localDiff(before, after));

/**
 * Der Patch, der einen Termin mit Uhrzeit auf einen neuen Beginn legt (und beim Ziehen am Rand auf
 * ein neues Ende), in der Zone des Termins oder, wenn die keinen IANA-Namen hat, in der der App:
 * Stalwart nimmt nur solche ("Time zones must be names from the IANA Time Zone Database"). Für das
 * Ziehen im Raster.
 */
export const movePatch = (
  event: CalendarEvent,
  start: Date,
  end?: Date,
): Record<string, unknown> => {
  const own = event.timeZone ?? ZONE;
  const zone = intlZone(own) === own ? own : ZONE;
  const startLocal = toLocal(start, zone);
  // The length on the wall clock, the way Stalwart reads it back (see localEnd in jscalendar.ts).
  const minutes = end && Math.max(15, localDiff(startLocal, toLocal(end, zone)));
  return {
    start: startLocal,
    ...(zone === own ? {} : { timeZone: ZONE }),
    ...(minutes ? { duration: toDuration(minutes) } : {}),
  };
};
