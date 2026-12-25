/**
 * Das Logo der Firma neben einer Mail (server/logos/): für welche Domains es eins gibt und welcher
 * Absender es bekommt. Eine bestandene Prüfung (SPF, DKIM, DMARC) sagt nur, dass die Mail von der
 * Domain kommt, nicht, wem sie gehört: Auch „weber-haustechnlk.de“ besteht sie und kann das Logo der
 * echten Firma zeigen. Darum nur für Domains, die man kennt, und nie neben einer Warnung. Rein.
 */
import type { EmailAddress } from "@/model/jmap";
import { type Colleague, impersonatedColleague } from "./colleague-name";
import { asciiDomain, domainOf, isDomain, normalDomain } from "./external-hint";
import { lookalikeOf, registered, withinAny } from "./lookalike";
import { lookup } from "./lookup";
import { type SenderCheck, trustedFor } from "./sender-check";

/**
 * Anbieter, bei denen jeder ein Postfach bekommt: Ihr Logo sagt nichts über die Person. Die ersten
 * gibt es unter vielen Endungen („gmx.li“, „yahoo.co.uk“), darum zählt nur ihr Name. Vollständig
 * kann die Liste nicht sein; es sind die verbreiteten.
 */
const PROVIDER_NAMES = new Set(
  (
    "aol fastmail gmail gmx googlemail hotmail icloud laposte live mail mailbox msn " +
    "outlook posteo proton protonmail rocketmail tuta tutamail tutanota yahoo yandex ymail zoho"
  ).split(" "),
);
const PROVIDER_DOMAINS = new Set([
  "163.com",
  "1und1.de",
  "a1.net",
  "alice-dsl.net",
  "alice.de",
  "aon.at",
  "arcor.de",
  "att.net",
  "bluewin.ch",
  "btinternet.com",
  "chello.at",
  "comcast.net",
  "directbox.com",
  "disroot.org",
  "email.de",
  "ewe.net",
  "ewetel.net",
  "firemail.de",
  "free.fr",
  "freenet.de",
  "hey.com",
  "hispeed.ch",
  "hushmail.com",
  "inode.at",
  "kabelbw.de",
  "kabelmail.de",
  "keemail.me",
  "libero.it",
  "liwest.at",
  "mac.com",
  "magenta.at",
  "magenta.de",
  "me.com",
  "mnet-online.de",
  "netcologne.de",
  "o2mail.de",
  "o2online.de",
  "online.de",
  "orange.fr",
  "osnanet.de",
  "pm.me",
  "qq.com",
  "riseup.net",
  "sfr.fr",
  "sunrise.ch",
  "systemli.org",
  "t-online.de",
  "unitybox.de",
  "versanet.de",
  "vodafone.de",
  "vodafonemail.de",
  "wanadoo.fr",
  "web.de",
]);

/** So viele Domains fragt eine App höchstens an; der Server nimmt nicht mehr. */
export const MAX_LOGO_DOMAINS = 2000;

/**
 * Die Domain, unter der das Logo zu einer Domain liegt: die registrierte, in ASCII-Form
 * („news.firma.de“ hat das von „firma.de“). Undefined bei einem Mailanbieter und bei allem, was
 * keine registrierte Domain ist; eine Endung nur aus Ziffern ist eine IPv4-Adresse (RFC 3696 §2).
 */
export const logoDomain = (domain: string): string | undefined => {
  const name = asciiDomain(normalDomain(domain));
  if (!isDomain(name) || /\.\d+$/.test(name)) return undefined;
  const own = registered(name);
  if (!own || PROVIDER_NAMES.has(own.name) || PROVIDER_DOMAINS.has(own.domain)) return undefined;
  return own.domain;
};

/**
 * Die Domains, deren Logos die App braucht, jede einmal und immer in derselben Reihenfolge. Sind es
 * zu viele, bleiben die zuerst genannten.
 */
export const logoDomains = (domains: Iterable<string>): string[] => {
  const own = [...new Set(domains)].flatMap((domain) => logoDomain(domain) ?? []);
  return [...new Set(own)].slice(0, MAX_LOGO_DOMAINS).sort();
};

export const logoUrl = (domain: string, version: number): string =>
  `/api/logos/${encodeURIComponent(domain)}?v=${version}`;

/** Ein Absender, den die Prüfung für seine Domain bestätigt hat (`confirmedCheck`). */
export type ConfirmedSender = { from: EmailAddress; check: SenderCheck };

/**
 * Findet das Logo zu einem bestätigten Absender. Ohne Logo bleibt, wessen Domain weder bei einem
 * geteilten Kontakt steht noch in der Firmenverwaltung, und wer die rote Marke der Liste trägt („Ähnliche
 * Domain“, „Name passt nicht“, features/mail/external-mark.tsx).
 */
export const logoFinder =
  ({
    versions,
    contacts,
    named,
    shielded,
    trusted,
    colleagues,
    companyDomains,
  }: {
    /** Domain → Stand jedes Logos, das der Server hat (/api/logos). */
    versions: Record<string, number>;
    /** Die Domains der geteilten Kontakte, als `logoDomain`. */
    contacts: ReadonlySet<string>;
    /** Partner- und vertrauenswürdige Domains; sie gelten mit ihren Subdomains, nicht darüber. */
    named: readonly string[];
    shielded: readonly string[];
    trusted: string[];
    colleagues: Colleague[];
    companyDomains: string[];
  }) =>
  ({ from, check }: ConfirmedSender): string | undefined => {
    const sender = domainOf(from.email);
    const domain = logoDomain(sender);
    const version = domain && lookup(versions, domain);
    if (!domain || version === undefined) return undefined;
    if (!contacts.has(domain) && !withinAny(sender, named)) return undefined;
    if (lookalikeOf(sender, shielded, trustedFor(check, sender, trusted))) return undefined;
    if (impersonatedColleague(from, colleagues, companyDomains)) return undefined;
    return logoUrl(domain, Number(version));
  };
