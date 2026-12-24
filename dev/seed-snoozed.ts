/**
 * Snooze in a fresh demo: a mail at Jonas's and one in info@ are already put away, so the folder
 * “Wiedervorlage” and “Alle Wiedervorlagen” show something at once. The mails wait in the folder
 * (src/demo/store.ts); their times are the Wiedervorlagen (src/demo/snooze.ts). Only the demo uses
 * it; the local Stalwart's seed (seed-data.ts) keeps every mail in the inbox.
 */
import { SNOOZED_NAME } from "../server/snooze/snooze";
import { info } from "./seed-people";
import type { DemoMail } from "./seed-second-domain";

/** Where a mail put away waits; the folder has the role "snoozed". */
export const SNOOZED_FOLDER = SNOOZED_NAME;

export type SnoozedSeed = {
  owner: string;
  subject: string;
  /** Hours from the start of the demo until it comes back. */
  inHours: number;
};

export const snoozedSeed: SnoozedSeed[] = [
  // info@'s comes back first, so a visitor who waits sees a mail return.
  { owner: "info", subject: "Frage zur Jahreswartung Heizung", inHours: 20 },
  // A seed mail of Jonas's that no test, chat card or task of the demo needs in the inbox.
  { owner: "jonas", subject: "Newsletter: Herbstaktion Wärmepumpen", inHours: 44 },
];

/** The one mail in the demo's info@ that no other part of the demo uses, so it can be away. */
export const snoozedDemoMails: DemoMail[] = [
  {
    id: "jahreswartung@example-privat.test",
    owner: "info",
    folder: SNOOZED_FOLDER,
    from: ["Gerd Naumann", "g.naumann@example-privat.test"],
    to: [info],
    subject: "Frage zur Jahreswartung Heizung",
    body: "Guten Tag,\n\nunsere Heizung wird im Februar zehn Jahre alt. Wann wäre bei Ihnen ein Termin für die Jahreswartung frei?\n\nGerd Naumann",
    hoursAgo: 30,
    seen: true,
  },
];

/** Whether a seed mail of the test data is one of those put away at the start. */
export const isSnoozedSeed = (mail: { owner: string; subject: string }) =>
  snoozedSeed.some(({ owner, subject }) => owner === mail.owner && subject === mail.subject);
