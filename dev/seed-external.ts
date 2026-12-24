/**
 * Das weitere Postfach der Demo (#570): Jonas hat auch eine private Adresse bei einem Mailanbieter,
 * die Kontext in seinen Posteingang holt (server/external). Ihre Mails zeigen diese Adresse als
 * Abzeichen (src/lib/own-addresses.ts `badgeAddresses`). Nur die Demo nutzt es
 * (src/demo/external.ts); die Testdaten des lokalen Stalwart kennen keinen Anbieter, die E2E-Tests
 * holen dafür Max' Postfach über IMAP.
 */
import type { DemoMail } from "./seed-second-domain";

export const EXTERNAL_OWNER = "jonas";
export const EXTERNAL_ADDRESS = "jonas.weber@freemail.test";

const verein: [string, string] = ["SV Bühl Handball", "vorstand@sv-buehl.test"];
const shop: [string, string] = ["Fahrradladen Kessler", "service@kessler-raeder.test"];

/** Vom Anbieter abgeholt: eine an die Adresse in An, eine per Bcc (nur in Delivered-To). */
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
