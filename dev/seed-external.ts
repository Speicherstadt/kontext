/**
 * The demo's other mailbox (#570): Jonas also has a private address at a mail provider, which
 * Kontext fetches into his inbox (server/external). Its mails show that address as their badge
 * (src/lib/own-addresses.ts `badgeAddresses`). Only the demo uses it (src/demo/external.ts); the
 * local Stalwart's seed knows no provider, its e2e tests take Max's mailbox over IMAP instead.
 */
import type { DemoMail } from "./seed-second-domain";

export const EXTERNAL_OWNER = "jonas";
export const EXTERNAL_ADDRESS = "jonas.weber@freemail.test";

const verein: [string, string] = ["SV Bühl Handball", "vorstand@sv-buehl.test"];
const shop: [string, string] = ["Fahrradladen Kessler", "service@kessler-raeder.test"];

/** Fetched from the provider: one to the address in To, one by Bcc (only in Delivered-To). */
export const externalMails: DemoMail[] = [
  {
    id: "training-januar@sv-buehl.test",
    owner: EXTERNAL_OWNER,
    folder: "Posteingang",
    from: verein,
    to: [["Jonas Weber", EXTERNAL_ADDRESS]],
    subject: "Training ab Januar wieder dienstags",
    body: "Hallo Jonas,\n\nab dem 7. Januar trainieren wir wieder dienstags um 19 Uhr in der Großsporthalle. Kannst du die Schlüssel für die Halle übernehmen?\n\nSportliche Grüße\nder Vorstand",
    hoursAgo: 3,
  },
  {
    id: "inspektion-fertig@kessler-raeder.test",
    owner: EXTERNAL_OWNER,
    folder: "Posteingang",
    from: shop,
    to: [["Kundinnen und Kunden", "kunden@kessler-raeder.test"]],
    deliveredTo: EXTERNAL_ADDRESS,
    subject: "Ihr Rad ist fertig",
    body: "Guten Tag,\n\ndie Inspektion Ihres Rads ist abgeschlossen. Sie können es ab morgen zu unseren Öffnungszeiten abholen.\n\nIhr Fahrradladen Kessler",
    hoursAgo: 30,
    seen: true,
  },
];
