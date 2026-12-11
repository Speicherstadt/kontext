/**
 * Der Tag der Testdaten. Der Seed legt seine Termine relativ zu dem Tag, an dem er in Berlin
 * läuft (dev/seed-objects.ts `localStart`); ein Test nach Mitternacht sah den nächsten Tag, die
 * Termine von „heute“ waren für ihn die von gestern (#452). Tests, die sie suchen, fragen den
 * Tag des Seeds statt der Uhr und stellen die Uhr des Browsers darauf.
 */
import type { Page } from "@playwright/test";
import { inBerlin } from "./berlin";
import { jmapAs, personalAccountId } from "./helpers";

const CALENDARS = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars"];

/** Diesen Termin legt der Seed auf seinen eigenen Tag („day: 0“, dev/seed-pim.ts). */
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
  // Eine LocalDateTime in Europe/Berlin (RFC 8984 §1.4.5): ihr Datum ist der Tag des Seeds.
  return anchor.start.slice(0, 10);
};

/** Der Tag des Seeds in Berlin als „YYYY-MM-DD“; einmal je Test-Worker gelesen. */
export const seedDay = () => {
  known ??= readSeedDay();
  return known;
};

/**
 * Die Uhr des Browsers steht am Tag des Seeds auf 9:00 (Berlin), vor seinem ersten Termin; ihre
 * Timer laufen weiter. Nach der Anmeldung und vor der Ansicht, die die Termine zeigt.
 */
export const atSeedDay = async (page: Page) => {
  await page.clock.setFixedTime(inBerlin(await seedDay(), "09:00"));
};
