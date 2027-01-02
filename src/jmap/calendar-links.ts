/**
 * Links, über die jemand ohne Konto einen Kalender abonniert (x:CalendarLink, neu in Stalwart
 * 1.4.0; CalendarLink in crates/registry/src/schema/structs.rs). Stalwart macht die Adresse
 * (/calfeed/<id>-<secret>.ics, crates/scheduling/src/publish.rs) und entscheidet, was sie zeigt:
 * nie Gäste, private Termine nur als belegt, geheime nie (crates/groupware/src/calendar/publish.rs).
 * Rechte: calendarLinkPublish und sysCalendarLink* in den Rollen User und Group.
 */
import { addDays, dateKey, fromLocal } from "@/lib/jscalendar";
import { assertSetOk, assertSetOrGone, CAPABILITIES, isJmapError, type JmapClient } from "./client";

const STALWART = [CAPABILITIES.core, CAPABILITIES.stalwart];
const WHAT = "Kalender-Link";

/** `busy`: nur wann belegt ist; `full`: auch Titel, Ort, Notizen und Videobesprechung. */
export type LinkDetail = "busy" | "full";

export type CalendarLink = {
  id: string;
  calendarId: string;
  label: string | null;
  detail: LinkDetail;
  expiresAt: string | null;
  createdAt: string;
  /** Stalwart schreibt es höchstens einmal je Stunde (LAST_USED_INTERVAL in publish.rs). */
  lastUsedAt: string | null;
  url: string;
};

const PROPERTIES = ["calendarId", "label", "detail", "expiresAt", "createdAt", "lastUsedAt", "url"];

/** Eine gültige ID, die kein Kalender trägt: Stalwart zählt die Kalender eines Kontos von 0 an. */
const NO_CALENDAR = "zzzzzz";

type SetAnswer = { notCreated?: Record<string, { type: string }> };

/**
 * Ob sich in diesem Konto Links anlegen lassen. Die Einstellung `publishEnable` und die Rechte der
 * Gruppe eines Postfachs kann die Person nicht lesen, deshalb ein Anlegen, das an seinem Kalender
 * scheitern muss: Stalwart prüft zuerst `publishEnable` und die Rechte (beides „forbidden“), dann
 * den Kalender („invalidProperties“; `prepare_link` in crates/scheduling/src/publish.rs). Vor 1.4.0
 * kennt es die Methode nicht.
 */
export const calendarLinksAvailable = async (
  client: JmapClient,
  accountId: string,
): Promise<boolean> => {
  try {
    const { notCreated } = await client.call<SetAnswer>(
      "x:CalendarLink/set",
      { accountId, create: { p: { calendarId: NO_CALENDAR } } },
      STALWART,
    );
    return notCreated?.p?.type === "invalidProperties";
  } catch (error) {
    if (isJmapError(error) && ["forbidden", "unknownMethod"].includes(error.type)) return false;
    throw error;
  }
};

/** Die Links aller Kalender eines Kontos, der neueste zuerst. */
export const listCalendarLinks = async (
  client: JmapClient,
  accountId: string,
): Promise<CalendarLink[]> => {
  const { list } = await client.call<{ list: CalendarLink[] }>(
    "x:CalendarLink/get",
    { accountId, ids: null, properties: PROPERTIES },
    STALWART,
  );
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

export type NewCalendarLink = {
  calendarId: string;
  label: string;
  detail: LinkDetail;
  /** Der letzte Tag, an dem der Link gilt („2027-06-30“); leer heißt ohne Ablauf. */
  lastDay: string;
};

/** Stalwarts UTCDateTime steht ohne Bruchteile (crates/registry/src/types/datetime.rs). */
const utc = (date: Date) => date.toISOString().replace(/\.\d{3}Z$/, "Z");

/** Der Link gilt den ganzen letzten Tag, läuft also mit dem Beginn des nächsten ab. */
const expiryAfter = (lastDay: string) => utc(fromLocal(`${addDays(lastDay, 1)}T00:00:00`));

/** Ob über den Link noch jemand etwas sieht (`is_expired` in publish.rs). */
export const isLive = ({ expiresAt }: CalendarLink, now: Date): boolean =>
  !expiresAt || new Date(expiresAt).getTime() > now.getTime();

/** Umgekehrt: der letzte Tag, an dem ein Link gilt. */
export const lastDayOf = (expiresAt: string): string =>
  dateKey(new Date(new Date(expiresAt).getTime() - 1));

/** Zurück kommt die ID des neuen Links. */
export const createCalendarLink = async (
  client: JmapClient,
  accountId: string,
  { calendarId, label, detail, lastDay }: NewCalendarLink,
): Promise<string | undefined> => {
  const link = {
    calendarId,
    label: label.trim(),
    detail,
    ...(lastDay ? { expiresAt: expiryAfter(lastDay) } : {}),
  };
  const result = await client.call<{ created?: Record<string, { id: string }> }>(
    "x:CalendarLink/set",
    { accountId, create: { l: link } },
    STALWART,
  );
  assertSetOk(result, WHAT);
  return result.created?.l?.id;
};

/** Gibt dem Link eine neue Adresse; die alte antwortet danach mit 404. */
export const renewCalendarLink = async (client: JmapClient, accountId: string, id: string) =>
  assertSetOk(
    await client.call(
      "x:CalendarLink/set",
      { accountId, update: { [id]: { regenerate: true } } },
      STALWART,
    ),
    WHAT,
  );

export const deleteCalendarLink = async (client: JmapClient, accountId: string, id: string) =>
  assertSetOrGone(
    await client.call("x:CalendarLink/set", { accountId, destroy: [id] }, STALWART),
    WHAT,
  );
