/**
 * Termine aus Stalwart in der Form, die `CalendarEvent` (jscalendar.ts, RFC 8984) verspricht.
 * Stalwart prüft nicht jedes Feld, das ein anderes Programm geschrieben hat, und gibt es so
 * zurück; ein Feld in anderer Form gilt hier als nicht angegeben. Felder, die Kontext nicht kennt,
 * und alles Gültige bleiben, wie sie sind: Was Kontext davon zurückschreibt, verliert nichts. Rein.
 */
import { pathOf } from "./json-pointer";
import { hasStart } from "./local-time";
import { lookup } from "./lookup";

type Entries = Record<string, unknown>;

type Shape = {
  /** Der Wert, soweit er passt; undefined, wenn nicht. */
  read: (value: unknown) => unknown;
  /** Die Form unter einem Schlüssel; undefined, wo es darunter nichts gibt. */
  under: (key: string) => Shape | undefined;
};

const isEntries = (value: unknown): value is Entries =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const single = (fits: (value: unknown) => boolean): Shape => ({
  read: (value) => (fits(value) ? value : undefined),
  under: () => undefined,
});

const text = single((value) => typeof value === "string");
const flag = single((value) => typeof value === "boolean");
const count = single((value) => typeof value === "number");
const anything: Shape = { read: (value) => value, under: () => anything };

/** Eine Ortszeit (RFC 8984 §1.4.5), dieselbe Regel wie für den Beginn eines Termins. */
const isLocalTime = (value: unknown): boolean => hasStart({ start: value });
const localTime = single(isLocalTime);

/** Eine Ortszeit, eine UTC-Zeit (§1.4.4) oder nur ein Tag, wie manche das Ende einer Serie nennen. */
const DATE_TIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z?)?$/;
const time = single(
  (value) => typeof value === "string" && DATE_TIME.test(value) && !Number.isNaN(Date.parse(value)),
);

const orNull = (shape: Shape): Shape => ({
  ...shape,
  read: (value) => (value === null ? null : shape.read(value)),
});

/** Liest jeden Eintrag; dasselbe Objekt, wenn alles passt. */
const readEntries = (object: Entries, read: (key: string, value: unknown) => unknown): Entries => {
  const entries = Object.entries(object);
  const fitting = entries.map(([key, value]) => [key, read(key, value)] as const);
  return fitting.every(([, value], index) => value === entries[index]![1])
    ? object
    : Object.fromEntries(fitting.filter(([, value]) => value !== undefined));
};

/** Ein Objekt mit diesen Feldern; ohne eines der nötigen passt es nicht. */
const object = (fields: Record<string, Shape>, needed: string[] = []): Shape => {
  const under = (key: string) => lookup(fields, key) ?? anything;
  return {
    under,
    read: (value) => {
      if (!isEntries(value)) return undefined;
      const fitting = readEntries(value, (key, inner) => under(key).read(inner));
      return needed.every((key) => fitting[key] !== undefined) ? fitting : undefined;
    },
  };
};

/** Eine Zuordnung unter frei gewählten Schlüsseln. */
const map = (item: Shape, isKey: (key: string) => boolean = () => true): Shape => {
  const under = (key: string) => (isKey(key) ? item : undefined);
  return {
    under,
    read: (value) =>
      isEntries(value) ? readEntries(value, (key, inner) => under(key)?.read(inner)) : undefined,
  };
};

/** Eine Liste ohne die Einträge, die nicht passen; bleibt keiner, gilt sie als nicht angegeben. */
const list = (item: Shape): Shape => ({
  under: () => undefined,
  read: (value) => {
    if (!Array.isArray(value)) return undefined;
    const fitting = value.map(item.read);
    if (fitting.every((entry, index) => entry === value[index])) return value;
    const kept = fitting.filter((entry) => entry !== undefined);
    return kept.length ? kept : undefined;
  },
});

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
