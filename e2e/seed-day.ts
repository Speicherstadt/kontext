/**
 * The day of the test data. The seed places its events relative to the day it runs in Berlin
 * (dev/seed-objects.ts `localStart`); a test that ran after midnight saw the next day, so the
 * events of "today" were yesterday's for it (#452). Tests that look for them ask the seed's day
 * instead of the clock, and set the browser's clock to it.
 */
import type { Page } from "@playwright/test";
import { jmapAs, personalAccountId } from "./helpers";

const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

/** The seed puts this event on its own day ("day: 0", dev/seed-pim.ts). */
const ANCHOR = "baubesprechung-hoffmann";

let known: Promise<string> | undefined;

const readSeedDay = async () => {
  const { list } = await jmapAs("jonas").call<{ list: { uid: string; start: string }[] }>(
    "CalendarEvent/get",
    { accountId: await personalAccountId("jonas"), properties: ["uid", "start"] },
    CALENDARS,
  );
  const anchor = list.find((event) => event.uid === ANCHOR);
  if (!anchor) throw new Error(`Termin ${ANCHOR} fehlt in den Testdaten`);
  // A LocalDateTime in Europe/Berlin (RFC 8984 §1.4.4): its date is the seed's day.
  return anchor.start.slice(0, 10);
};

/** The seed's day in Berlin as "YYYY-MM-DD"; read once per test worker. */
export const seedDay = () => {
  known ??= readSeedDay();
  return known;
};

/** The day after a day, both as "YYYY-MM-DD". */
export const dayAfter = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Berlin's offset from UTC on a day, as "+01:00" or "+02:00". */
const berlinOffset = (day: string) =>
  new Intl.DateTimeFormat("en", { timeZone: "Europe/Berlin", timeZoneName: "longOffset" })
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .find((part) => part.type === "timeZoneName")!
    .value.slice(3);

/** A moment on a day in Berlin, `time` as "HH:MM". */
export const inBerlin = (day: string, time: string) =>
  new Date(`${day}T${time}:00${berlinOffset(day)}`);

/**
 * The browser's clock stands on the seed's day at 9:00 (Berlin), before its first event; its
 * timers keep running. After the sign-in and before the view that shows the events.
 */
export const atSeedDay = async (page: Page) => {
  await page.clock.setFixedTime(inBerlin(await seedDay(), "09:00"));
};
