/**
 * Termine aus Stalwart in der Form, die `CalendarEvent` (jscalendar.ts, RFC 8984) verspricht.
 * Stalwart prüft nicht jedes Feld, das ein anderes Programm geschrieben hat, und gibt es so
 * zurück; ein Feld in anderer Form gilt hier als nicht angegeben. Felder, die Kontext nicht kennt,
 * und alles Gültige bleiben, wie sie sind, damit ein Import sie behält. Rein.
 */
import { pathOf } from "./json-pointer";
import { hasStart } from "./local-time";
import {
  count,
  flag,
  isEntries,
  list,
  map,
  object,
  orNull,
  readEntries,
  type Shape,
  single,
  text,
} from "./shape";

/** Eine Ortszeit (RFC 8984 §1.4.5), dieselbe Regel wie für den Beginn eines Termins. */
const isLocalTime = (value: unknown): boolean => hasStart({ start: value });
const localTime = single(isLocalTime);

/** Eine Ortszeit, eine UTC-Zeit (§1.4.4) oder nur ein Tag, wie manche das Ende einer Serie nennen. */
const DATE_TIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z?)?$/;
const time = single(
  (value) => typeof value === "string" && DATE_TIME.test(value) && !Number.isNaN(Date.parse(value)),
);

const counts = list(count);

/** `frequency` und `day` sind Pflicht (RFC 8984 §4.3.3). */
const recurrenceRule = object(
  {
    frequency: text,
    interval: count,
    byDay: list(object({ day: text, nthOfPeriod: count }, ["day"])),
    byMonthDay: counts,
    byMonth: list(text),
    byYearDay: counts,
    byWeekNo: counts,
    byHour: counts,
    byMinute: counts,
    bySecond: counts,
    bySetPosition: counts,
    firstDayOfWeek: text,
    rscale: text,
    skip: text,
    count,
    until: time,
  },
  ["frequency"],
);

const participant = object({
  name: text,
  email: text,
  calendarAddress: text,
  kind: text,
  isOwner: flag,
  roles: map(flag),
  participationStatus: text,
  expectReply: flag,
});

const alert = object({
  action: text,
  trigger: object({ offset: text, relativeTo: text }),
  relatedTo: map(object({ relation: map(flag) })),
});

/** Die Form an einem Zeiger wie "locations/x/name"; undefined, wenn es die Stelle nicht gibt. */
const shapeAt = (pointer: string): Shape | undefined =>
  pathOf(pointer).reduce<Shape | undefined>((shape, key) => shape?.under(key), event);

/**
 * Eine Änderung (PatchObject, RFC 8984 §1.4.9): Schlüssel sind Zeiger, null nimmt etwas weg. Nur
 * der Beginn lässt sich nicht wegnehmen, jeder Termin hat einen. Unter einem ihrer Schlüssel liegt,
 * worauf er zeigt: Stalwart nennt eine Änderung an einem schon geänderten Termin einer Serie
 * "recurrenceOverrides/<Datum>/locations~1x~1name"
 * (crates/jmap/src/calendar_event_notification/patch.rs).
 */
const patch: Shape = {
  under: (pointer) => shapeAt(pointer),
  read: (value) =>
    isEntries(value)
      ? readEntries(value, (pointer, inner) => {
          const shape = shapeAt(pointer);
          return shape && inner === null && pointer !== "start" ? null : shape?.read(inner);
        })
      : undefined,
};

const EVENT_FIELDS: Record<string, Shape> = {
  uid: text,
  sequence: count,
  title: text,
  description: text,
  descriptionContentType: text,
  start: localTime,
  timeZone: orNull(text),
  duration: text,
  showWithoutTime: flag,
  locations: map(object({ name: text })),
  virtualLocations: map(object({ name: text, uri: text })),
  participants: map(participant),
  links: orNull(map(object({ href: text, title: text }))),
  organizerCalendarAddress: text,
  freeBusyStatus: text,
  privacy: text,
  status: text,
  keywords: map(flag),
  recurrenceRule: orNull(recurrenceRule),
  recurrenceOverrides: orNull(map(patch, isLocalTime)),
  recurrenceId: orNull(localTime),
  baseEventId: orNull(text),
  alerts: orNull(map(alert)),
  utcStart: time,
  utcEnd: time,
  // Aus CalendarEvent/parse: die iTIP-Methode und was in JSCalendar keinen Platz hat.
  method: text,
  iCalendar: object({ properties: list(single(Array.isArray)) }),
};

const event = object(EVENT_FIELDS);

/** Der Termin mit den Feldern, die ihre Form haben; derselbe, wenn alle sie haben. */
export const eventFields = <T extends object>(entry: T): T => event.read(entry) as T;

/** Dasselbe für eine Änderung an einem Termin (`recurrenceOverrides`, `eventPatch`). */
export const eventPatchFields = <T extends object>(changes: T): T => patch.read(changes) as T;
