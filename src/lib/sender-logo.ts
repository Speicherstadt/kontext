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

/** Anbieter, bei denen jeder ein Postfach bekommt: Ihr Logo sagt nichts über die Person. */
const MAIL_PROVIDERS = new Set([
  "1und1.de",
  "aol.com",
  "aol.de",
  "arcor.de",
  "bluewin.ch",
  "email.de",
  "fastmail.com",
  "freenet.de",
  "gmail.com",
  "gmx.at",
  "gmx.ch",
  "gmx.com",
  "gmx.de",
  "gmx.net",
  "googlemail.com",
  "hotmail.com",
  "hotmail.de",
  "icloud.com",
  "live.com",
  "live.de",
  "mac.com",
  "mail.de",
  "mailbox.org",
  "me.com",
  "msn.com",
  "online.de",
  "outlook.com",
  "outlook.de",
  "pm.me",
  "posteo.de",
  "proton.me",
  "protonmail.com",
  "t-online.de",
  "tutanota.com",
  "vodafone.de",
  "web.de",
  "yahoo.com",
  "yahoo.de",
  "ymail.com",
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
  const own = registered(name)?.domain;
  return own && !MAIL_PROVIDERS.has(own) ? own : undefined;
};

/** Die Domains, deren Logos die App braucht, jede einmal und immer in derselben Reihenfolge. */
export const logoDomains = (domains: Iterable<string>): string[] =>
  [...new Set([...domains].flatMap((domain) => logoDomain(domain) ?? []))]
    .sort()
    .slice(0, MAX_LOGO_DOMAINS);

export const logoUrl = (domain: string, version: number): string =>
  `/api/logos/${encodeURIComponent(domain)}?v=${version}`;

/** Ein Absender, den die Prüfung für seine Domain bestätigt hat (`confirmedCheck`). */
export type ConfirmedSender = { from: EmailAddress; check: SenderCheck };

/**
 * Findet das Logo zu einem bestätigten Absender. Ohne Logo bleibt, wessen Domain weder bei einem
 * Kontakt steht noch in der Firmenverwaltung, und wer die rote Marke der Liste trägt („Ähnliche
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
    /** Die Domains der eigenen Kontakte, als `logoDomain`. */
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
