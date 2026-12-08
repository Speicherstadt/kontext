/**
 * Der Tag der Testdaten. Der Seed legt seine Termine relativ zu dem Tag, an dem er in Berlin
 * läuft (dev/seed-objects.ts `localStart`); ein Test nach Mitternacht sah den nächsten Tag, die
 * Termine von „heute“ waren für ihn die von gestern (#452). Tests, die sie suchen, fragen den
 * Tag des Seeds statt der Uhr und stellen die Uhr des Browsers darauf.
 */
import type { Page } from "@playwright/test";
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

/** Der Tag nach einem Tag, beide als „YYYY-MM-DD“. */
export const dayAfter = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Berlins Abstand zu UTC in Minuten in einem Augenblick (60 oder 120). */
const berlinOffsetAt = (instant: number) => {
  const name = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Berlin",
    timeZoneName: "longOffset",
  })
    .formatToParts(instant)
    .find((part) => part.type === "timeZoneName")!.value; // "GMT+01:00"
  const [hours, minutes] = name.slice(4).split(":").map(Number);
  return (name[3] === "-" ? -1 : 1) * (hours! * 60 + minutes!);
};

/**
 * Ein Augenblick an einem Tag um `time` („HH:MM“) Berliner Zeit. Der Abstand zu UTC gilt für den
 * Augenblick selbst, nicht für den Tag: In der Nacht der Zeitumstellung ist er um 0:01 ein
 * anderer als mittags. Der zweite Schritt korrigiert die erste Schätzung.
 */
export const inBerlin = (day: string, time: string) => {
  const asUtc = Date.parse(`${day}T${time}:00Z`);
  const guess = asUtc - berlinOffsetAt(asUtc) * 60_000;
  return new Date(asUtc - berlinOffsetAt(guess) * 60_000);
};

/**
 * Die Uhr des Browsers steht am Tag des Seeds auf 9:00 (Berlin), vor seinem ersten Termin; ihre
 * Timer laufen weiter. Nach der Anmeldung und vor der Ansicht, die die Termine zeigt.
 */
export const atSeedDay = async (page: Page) => {
  await page.clock.setFixedTime(inBerlin(await seedDay(), "09:00"));
};
