/**
 * The demo's second domain: Weber Haustechnik also trades as "Weber Solar" (weber-solar.test), and
 * Jonas has an address there besides his main one, in the same mailbox (in Stalwart an alias of his
 * account). The list shows which of his addresses a mail went to (src/lib/own-addresses.ts). Only
 * the demo uses it (src/demo/store.ts); the local Stalwart's seed (seed-data.ts) keeps one domain.
 */
import type { SeedMail } from "./seed-data";

export const SECOND_DOMAIN = "weber-solar.test";

/** The further addresses of an account, by its id. */
export const ALIASES: Record<string, string[]> = { jonas: [`jonas@${SECOND_DOMAIN}`] };

/** A seed mail with the Delivered-To Stalwart writes on delivery, where the demo needs it. */
export type DemoMail = SeedMail & { deliveredTo?: string };

const brandt: [string, string] = ["Birgit Brandt", "b.brandt@example-privat.test"];
const solarwerk: [string, string] = ["Solarwerk Nord", "vertrieb@solarwerk-nord.test"];
const agentur: [string, string] = ["Energieagentur Mittelbaden", "newsletter@energieagentur.test"];

/** Mails to Jonas's second address: in To, as a subaddress, and by Bcc (only in Delivered-To). */
export const secondDomainMails: DemoMail[] = [
  {
    id: "pv-anfrage@example-privat.test",
    owner: "jonas",
    folder: "Posteingang",
    from: brandt,
    to: [["Weber Solar", `jonas@${SECOND_DOMAIN}`]],
    subject: "Anfrage Photovoltaik mit Speicher",
    body: "Hallo Herr Weber,\n\nwir planen für unser Einfamilienhaus eine PV-Anlage mit Batteriespeicher, etwa 10 kWp. Könnten Sie sich das Dach in den nächsten Wochen einmal ansehen und uns ein Angebot machen?\n\nViele Grüße\nBirgit Brandt",
    hoursAgo: 2,
  },
  {
    id: "lieferzeiten-wechselrichter@solarwerk-nord.test",
    owner: "jonas",
    folder: "Posteingang",
    from: solarwerk,
    to: [["Weber Solar Einkauf", `jonas+lieferanten@${SECOND_DOMAIN}`]],
    subject: "Lieferzeiten Wechselrichter im Dezember",
    body: "Guten Tag,\n\ndie Hybrid-Wechselrichter der 10-kW-Klasse sind ab KW 50 wieder lieferbar. Bestellungen bis zum 5. Dezember gehen noch vor den Feiertagen raus.\n\nMit freundlichen Grüßen\nSolarwerk Nord, Vertrieb",
    hoursAgo: 6,
    seen: true,
  },
  {
    id: "foerderung-speicher@energieagentur.test",
    owner: "jonas",
    folder: "Posteingang",
    from: agentur,
    to: [["Abonnenten", "abonnenten@energieagentur.test"]],
    deliveredTo: `jonas@${SECOND_DOMAIN}`,
    subject: "Förderprogramm Batteriespeicher 2027",
    body: "Das Land fördert ab Januar Batteriespeicher in Verbindung mit neuen PV-Anlagen. Anträge stellen Fachbetriebe gemeinsam mit den Kunden; die Einzelheiten folgen im nächsten Rundschreiben.",
    hoursAgo: 28,
    seen: true,
  },
];
