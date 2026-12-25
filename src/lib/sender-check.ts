/**
 * The sender check of a mail: what the mail server found when the mail came in (SPF, DKIM, DMARC,
 * reverse DNS, spam score), and the warnings the reading pane shows from it.
 *
 * Stalwart writes Authentication-Results (RFC 8601) and Received-SPF only for mail from the
 * internet (port 25), and puts them on top (crates/smtp/src/inbound/data.rs). Only the topmost
 * header counts: anything below it came with the mail and may be forged by the sender. A mail
 * without one did not come in from outside: sent by a colleague, or brought over by a move.
 */
import type { EmailAddress } from "@/model/jmap";
import { sameAddress } from "./addresses";
import { type Colleague, impersonatedColleague } from "./colleague-name";
import { asciiDomain, isDomain, normalDomain } from "./external-hint";
import { lookalikeOf, sameRegistered, withinAny } from "./lookalike";

export type MethodResult = {
  /** "pass", "fail", "softfail", "neutral", "none", "temperror", "permerror", … */
  result: string;
  /** The domain the result is about: header.d (DKIM), smtp.mailfrom (SPF), header.from (DMARC). */
  domain?: string;
};

export type SenderCheck = {
  spf?: MethodResult;
  dkim?: MethodResult;
  dmarc?: MethodResult;
  iprev?: MethodResult;
};

/** White space as RFC 5322 §3.2.2 has it; other Unicode spaces belong to the word. */
const WHITE_SPACE = new Set([" ", "\t", "\r", "\n"]);

/** Where splitting the header has got to, one character at a time. */
type Scan = {
  resinfos: string[][];
  words: string[];
  word: string;
  /** How deep inside comments in parentheses. */
  depth: number;
  quoted: boolean;
  /** The character before was a backslash (quoted-pair). */
  escaped: boolean;
};

/**
 * Ends the word. The lists grow in place: they belong to this one scan (`splitResinfo` makes them),
 * and a copy per word or result is quadratic, seconds for a header whose length the sender chooses.
 */
const endWord = (scan: Scan): Scan => {
  if (!scan.word) return scan;
  scan.words.push(scan.word);
  return { ...scan, word: "" };
};

const scanChar = (scan: Scan, char: string): Scan => {
  if (scan.escaped)
    return { ...scan, escaped: false, word: scan.depth === 0 ? scan.word + char : scan.word };
  if (char === "\\" && (scan.quoted || scan.depth > 0)) return { ...scan, escaped: true };
  if (scan.quoted)
    return char === '"' ? { ...scan, quoted: false } : { ...scan, word: scan.word + char };
  if (char === "(")
    return scan.depth === 0 ? { ...endWord(scan), depth: 1 } : { ...scan, depth: scan.depth + 1 };
  if (scan.depth > 0) return char === ")" ? { ...scan, depth: scan.depth - 1 } : scan;
  if (char === '"') return { ...scan, quoted: true };
  if (char === ";") {
    const ended = endWord(scan);
    ended.resinfos.push(ended.words);
    return { ...ended, words: [] };
  }
  if (WHITE_SPACE.has(char)) return endWord(scan);
  return { ...scan, word: scan.word + char };
};

/**
 * The header as its resinfos (split on ";"), each as its words (split on white space), outside
 * comments in parentheses and quoted strings (RFC 8601 §2.2). Comments are left out; a quoted
 * string stays one word without its quotes, and a backslash in it takes the next character as it is
 * (quoted-pair, RFC 5322 §3.2.1).
 */
const splitResinfo = (header: string): string[][] => {
  const { resinfos, words } = endWord(
    Array.from(header).reduce(scanChar, {
      resinfos: [],
      words: [],
      word: "",
      depth: 0,
      quoted: false,
      escaped: false,
    }),
  );
  return [...resinfos, words].filter((resinfo) => resinfo.length > 0);
};

export const domainOf = (value: string | undefined): string | undefined =>
  value?.replace(/^"|"$/g, "").split("@").pop()?.toLowerCase() || undefined;

type Resinfo = { method: string; result: string; properties: Record<string, string> };

/** A resinfo's method, result and properties; a property named twice keeps its first value. */
const parseResinfo = ([head, ...props]: string[]): Resinfo => {
  const [method, result] = (head ?? "").toLowerCase().split("=");
  // Rückwärts, damit unter einem doppelten Schlüssel der erste Wert als letzter kommt und bleibt.
  const properties: Record<string, string> = Object.fromEntries(
    props.toReversed().flatMap((prop) => {
      const at = prop.indexOf("=");
      return at > 0 ? [[prop.slice(0, at).toLowerCase(), prop.slice(at + 1)]] : [];
    }),
  );
  return { method: method ?? "", result: result ?? "", properties };
};

/**
 * Liest den obersten Header Authentication-Results (JMAP `header:…:asText:all` liefert ihn zuerst).
 * SPF zählt nur für die MAIL-FROM-Identität (`smtp.mailfrom`), wie bei DMARC (RFC 9989 §4.4.2,
 * schon RFC 7489); ein Ergebnis nur für den HELO-Namen (`smtp.helo`) fällt weg. Bei leerem MAIL FROM prüft Stalwart postmaster@<HELO>, schreibt aber
 * `smtp.mailfrom=<>` (mail-auth src/auth_results.rs `set_spf_result`); das ist keine Domain.
 */
export const parseSenderCheck = (headers: string[] | null | undefined): SenderCheck | undefined => {
  const top = headers?.[0];
  if (!top) return undefined;
  const [, ...resinfos] = splitResinfo(top);
  const found = resinfos.map(parseResinfo);
  const spf = found.findLast((one) => one.method === "spf" && one.properties["smtp.mailfrom"]);
  // Eine gültige Signatur genügt, auch neben kaputten.
  const dkim =
    found.findLast((one) => one.method === "dkim" && one.result === "pass") ??
    found.find((one) => one.method === "dkim");
  const dmarc = found.findLast((one) => one.method === "dmarc");
  const iprev = found.findLast((one) => one.method === "iprev");
  const checked = (one: Resinfo, domain: string | undefined): MethodResult => ({
    result: one.result,
    domain: domainOf(domain),
  });
  return {
    ...(spf && { spf: checked(spf, spf.properties["smtp.mailfrom"]) }),
    ...(dkim && {
      dkim: checked(dkim, dkim.properties["header.d"] ?? dkim.properties["header.i"]),
    }),
    ...(dmarc && { dmarc: checked(dmarc, dmarc.properties["header.from"]) }),
    ...(iprev && { iprev: { result: iprev.result } }),
  };
};

/** X-Spam-Score is "spam, score=17.20" or "ham, score=-1.40" (crates/spam-filter/src/analysis/score.rs). */
export const parseSpamScore = (
  header: string | undefined,
): { isSpam: boolean; score: number } | undefined => {
  const match = header?.match(/^\s*(\w+)\s*,\s*score=(-?[\d.]+)/);
  return match ? { isSpam: match[1] === "spam", score: Number(match[2]) } : undefined;
};

/** Länger ist ein Domainname nicht (RFC 1035 §2.3.4, ohne den Punkt am Ende). */
const MAX_DOMAIN = 253;

/**
 * Eine Domain aus einem Header in ASCII-Form (Header tragen meist sie, ein From mit SMTPUTF8 die
 * Unicode-Form), sonst undefined: Längeres als ein Domainname, Adressliterale („[10.0.3.4]“) und
 * einzelne Labels sind keine. Die Länge zuerst, weil der Absender sie wählt. `isDomain` kürzt selbst
 * noch einmal: Was dabei erst zur Domain würde („bank.de..“), bliebe mit Punkt am Ende stehen und
 * hieße unter „de.“ registriert. Eine Endung nur aus Ziffern gibt es nicht (RFC 3696 §2), das ist
 * eine IPv4-Adresse ohne Klammern.
 */
const headerDomain = (value: string | undefined): string | undefined => {
  if (!value || value.length > MAX_DOMAIN) return undefined;
  const domain = asciiDomain(normalDomain(value));
  const plain = domain === normalDomain(domain) && !/\.\d+$/.test(domain);
  return plain && isDomain(domain) ? domain : undefined;
};

/**
 * Relaxed alignment (RFC 9989 §4.4.1, §4.4.2, früher RFC 7489 §3.1): beide Domains haben dieselbe
 * Organizational Domain. Stalwart findet sie für DMARC über den DNS Tree Walk (§4.10); ohne DNS
 * bestimmt Kontext sie über die Public Suffix List (`sameRegistered`, ICANN- und privater Teil):
 * „bounce.firma.de“ richtet „news.firma.de“ aus, „andere.co.uk“ nicht „firma.co.uk“, „evil.waw.pl“
 * nicht „firma.waw.pl“, eine Endung („co.uk“, „github.io“) keinen Namen darunter.
 */
export const aligned = (a: string | undefined, b: string | undefined): boolean => {
  const [first, second] = [headerDomain(a), headerDomain(b)];
  return Boolean(first && second && sameRegistered(first, second));
};

/**
 * Die Absenderdomain ist bestätigt: DMARC hat bestanden, oder SPF bzw. DKIM hat für eine
 * ausgerichtete Domain bestanden – aber nie bei `dmarc=fail` (ein fehlgeschlagenes DMARC hebt die
 * eigene Bestätigung über SPF/DKIM auf).
 */
export const isConfirmed = (check: SenderCheck, fromDomain: string | undefined): boolean =>
  check.dmarc?.result !== "fail" &&
  (check.dmarc?.result === "pass" ||
    (check.dkim?.result === "pass" && aligned(check.dkim.domain, fromDomain)) ||
    (check.spf?.result === "pass" && aligned(check.spf.domain, fromDomain)));

/**
 * Whether a mail may be taken as coming from its sender: confirmed for the sender's domain, or
 * checked by nobody (imported, or from a colleague inside); a failed check never.
 */
export const fromSender = (
  sender: string,
  authenticationResults: string[] | null | undefined,
): boolean => {
  const check = parseSenderCheck(authenticationResults);
  return !check || isConfirmed(check, domainOf(sender));
};

/** `isConfirmed`, but DMARC only for a domain aligned with the sender's (RFC 9989 §4.4). */
const confirmedFor = (check: SenderCheck, fromDomain: string): boolean =>
  isConfirmed(
    check.dmarc?.result === "pass" && !aligned(check.dmarc.domain, fromDomain)
      ? { ...check, dmarc: undefined }
      : check,
    fromDomain,
  );

/**
 * Das Ergebnis der Prüfung, wenn sie den Absender ausdrücklich bestätigt; strenger als `fromSender`:
 * Eine Mail, die niemand geprüft hat (umgezogen, von einem Kollegen), zählt nicht.
 */
export const confirmedCheck = (
  sender: string,
  authenticationResults: string[] | null | undefined,
): SenderCheck | undefined => {
  const check = parseSenderCheck(authenticationResults);
  const domain = domainOf(sender);
  return check && domain && confirmedFor(check, domain) ? check : undefined;
};

/**
 * Die vertrauenswürdigen Domains (Firmenverwaltung, #448), die bei einer Mail gelten: die, unter
 * denen ihr Absender liegt, wenn er bestätigt ist, sonst keine, denn unter einer unbestätigten
 * Domain kann jeder auftreten. Nur die Verwechslungs-Warnung fragt danach; alle anderen Prüfungen bleiben.
 */
export const trustedFor = (
  check: SenderCheck | undefined,
  fromDomain: string | undefined,
  trusted: string[],
): string[] =>
  check && fromDomain && confirmedFor(check, fromDomain)
    ? trusted.filter((domain) => withinAny(fromDomain, [domain]))
    : [];

/**
 * Die Domain, die man aus einer Warnung „Ähnliche Domain“ als vertrauenswürdig eintragen kann: die
 * genaue des Absenders (nicht die registrierte, so entschieden in #475; eine weitere Subdomain trägt
 * man eigens ein), wenn die Warnung ihm gilt und er bestätigt ist (sonst hülfe der Eintrag nicht,
 * `trustedFor`); sonst undefined.
 */
export const trustableDomain = (
  check: SenderCheck | undefined,
  from: EmailAddress | undefined,
  warning: { domain: string },
): string | undefined => {
  const domain = domainOf(from?.email);
  if (!check || !domain || !confirmedFor(check, domain)) return undefined;
  return asciiDomain(domain) === warning.domain ? warning.domain : undefined;
};

export type SenderWarning =
  | { kind: "lookalike"; domain: string; resembles: string }
  | { kind: "colleagueName"; colleague: string; address: string }
  | { kind: "ownDomain"; domain: string }
  | { kind: "notConfirmed"; domain: string }
  | { kind: "replyTo"; replyTo: string; from: string };

/** Ob die Warnung diese Adresse betrifft; die übrigen Arten gelten dem Absender, keiner Zieladresse. */
export const warnsAbout = (warning: SenderWarning, address: string): boolean =>
  (warning.kind === "replyTo" && sameAddress(warning.replyTo, address)) ||
  (warning.kind === "lookalike" && asciiDomain(domainOf(address) ?? "") === warning.domain);

/**
 * Absender- und Antwortadressen unter einer Domain, die einer geschützten nur ähnelt
 * (lib/lookalike.ts), je Domain einmal und in ASCII-Form, in der ein Homoglyph auffällt („xn--…“).
 */
const lookalikeWarnings = (
  addresses: EmailAddress[],
  shielded: string[],
  trusted: string[],
): SenderWarning[] =>
  [...new Set(addresses.flatMap((address) => domainOf(address.email) ?? []))].flatMap((domain) => {
    const resembles = lookalikeOf(domain, shielded, trusted);
    return resembles ? [{ kind: "lookalike", domain: asciiDomain(domain), resembles }] : [];
  });

/**
 * Was die Prüfung einer Mail von außen sagt, jeweils nur, wenn etwas nicht stimmt:
 * - sie gibt sich als die eigene Firma aus, wurde dafür aber nicht bestätigt;
 * - DMARC schlug fehl, oder SPF hart ohne bestandene DKIM-Signatur (ein Softfail allein ist bei
 *   weitergeleiteter Mail häufig und sagt zu wenig);
 * - Antworten gingen an eine andere Organisation als die des Absenders (Reply-To unter einer anderen
 *   registrierten Domain), ein Muster des Rechnungsbetrugs. Das ist keine DMARC-Ausrichtung, aber
 *   dieselbe Frage („gehört beides demselben?“), darum dieselbe Regel (`aligned`).
 */
const checkWarnings = (
  check: SenderCheck,
  from: EmailAddress,
  domain: string,
  replyTo: EmailAddress[] | null,
  ownDomains: string[],
): SenderWarning[] => {
  const warnings: SenderWarning[] = [];
  if (ownDomains.includes(domain)) {
    if (!isConfirmed(check, domain)) warnings.push({ kind: "ownDomain", domain });
  } else if (
    check.dmarc?.result === "fail" ||
    (check.dmarc?.result !== "pass" &&
      check.spf?.result === "fail" &&
      check.dkim?.result !== "pass")
  ) {
    warnings.push({ kind: "notConfirmed", domain });
  }
  const other = replyTo?.find((address) => {
    const replyDomain = domainOf(address.email);
    return replyDomain !== domain && !aligned(replyDomain, domain);
  });
  if (other) warnings.push({ kind: "replyTo", replyTo: other.email, from: from.email });
  return warnings;
};

/** Name (oder Adresse) eines Kollegen als Anzeigename einer fremden Adresse (lib/colleague-name.ts). */
const colleagueWarnings = (
  from: EmailAddress,
  colleagues: Colleague[],
  companyDomains: string[],
): SenderWarning[] => {
  const colleague = impersonatedColleague(from, colleagues, companyDomains);
  return colleague
    ? [{ kind: "colleagueName", colleague: colleague.name, address: from.email }]
    : [];
};

/**
 * Warnungen zu einer Mail: Absender oder Reply-To unter einer Domain, die einer eigenen oder einer
 * Partnerdomain ähnelt (`shielded`), und der Name eines Kollegen von fremder Adresse, bei jeder
 * Mail, weil der Kopf allein es verrät; und was die Prüfung sagt (`checkWarnings`), nur bei Mail,
 * die von außen kam.
 */
export const senderWarnings = ({
  check,
  from,
  replyTo,
  ownDomains,
  shielded,
  trusted = [],
  colleagues,
  companyDomains,
}: {
  check: SenderCheck | undefined;
  from: EmailAddress | undefined;
  replyTo: EmailAddress[] | null;
  ownDomains: string[];
  /** Eigene und Partnerdomains (mail-core/external-hint.ts `shieldedDomains`). */
  shielded: string[];
  /** Vertrauenswürdige Domains (mail-core/external-hint.ts `useTrustedDomains`). */
  trusted?: string[];
  /** Die Personen der Firma (directory/queries.ts `useColleagueNames`). */
  colleagues: Colleague[];
  /** Die eigenen Domains der Firma, ohne Partner (mail-core/external-hint.ts `useCompanyDomains`). */
  companyDomains: string[];
}): SenderWarning[] => {
  const domain = domainOf(from?.email);
  if (!from || !domain) return [];
  return [
    ...lookalikeWarnings([from, ...(replyTo ?? [])], shielded, trustedFor(check, domain, trusted)),
    ...colleagueWarnings(from, colleagues, companyDomains),
    ...(check ? checkWarnings(check, from, domain, replyTo, ownDomains) : []),
  ];
};
