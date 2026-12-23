/**
 * Where a link in a mail really leads, and whether it hides that: the target for the status line
 * of the reading pane, and a warning for a link one should not open unasked. Hosts come from the
 * browser's URL parser (WHATWG URL), which also writes `0x7f.1` as `127.0.0.1`. Pure.
 */
import { displayHost } from "./idn";
import { isOpenEnding, sameRegistered, within } from "./lookalike";

/** Why a link is suspicious; one sentence each in the dialog before it opens. */
export type LinkWarning =
  /** Sein Text ist eine Adresse unter einer anderen registrierten Domain (Stalwarts Spam-Tag `PHISHING`). */
  | { kind: "mismatch"; shown: string }
  /** Credentials before the host (RFC 3986, 3.2.1): "https://bank.de@example.net". */
  | { kind: "credentials" }
  /** An IP address instead of a domain. */
  | { kind: "ip" }
  /** A host not safe to show in Unicode (idn.ts) or longer than a host may be; its ASCII form is shown. */
  | { kind: "script" }
  /** Ein Link, der sich nicht einschätzen ließ (`uncheckedLink`). */
  | { kind: "unchecked" };

/** The target split for display, the host apart so it can stand out. */
export type LinkTarget = {
  before: string;
  host: string;
  after: string;
  warning: LinkWarning | null;
};

/**
 * Marks a suspicious link in the frame's document; set there by components/link-guard.tsx, so
 * the mail itself stays as it is.
 */
export const LINK_WARNING = "data-kontext-warning";

const parse = (text: string): URL | null => {
  try {
    return new URL(text);
  } catch {
    return null;
  }
};

/** Endings of file names that are no top-level domain: "Rechnung.pdf" is a file, not a site. */
export const FILE_ENDINGS = new Set([
  ...["pdf", "html", "htm", "php", "jpg", "jpeg", "png", "gif", "txt", "csv", "xml", "json"],
  ...["doc", "docx", "xls", "xlsx", "ppt", "pptx", "ics", "eml"],
]);

/** A text that is a whole web address or domain, with or without scheme and path. */
const ADDRESS = /^[\p{L}\p{N}.-]+\.(\p{L}{2,63})\.?(?:[:/?#]\S*)?$/u;

/** "。", "｡" and "．": a sentence end between Japanese or Chinese characters, else a dot. */
const STOP =
  /((?<=[\p{scx=Katakana}\p{scx=Hiragana}\p{scx=Han}])[。｡．](?=[\p{scx=Katakana}\p{scx=Hiragana}\p{scx=Han}]))|[。｡．]/gu;

/**
 * Zeichen, von denen nichts zu sehen ist: Formatzeichen (`Cf`), was ein Programm ohne eigene
 * Darstellung weglässt (`Default_Ignorable_Code_Point` in DerivedCoreProperties.txt, etwa U+034F
 * und U+FE0F), und leere Zeichen, die in keiner der beiden Listen stehen.
 */
const UNSEEN = /[\p{Cf}\p{Default_Ignorable_Code_Point}\u007f\u2800\u{1d159}]/gu;

/**
 * The text as one reads it, without what shows nothing (link-order.ts tells when it may be shown in another
 * order). A dot or colon that only looks like one counts as one: NFKC (UAX #15)
 * makes U+2024 ONE DOT LEADER, U+FF0E and U+FF1A plain, and U+3002 and U+FF61 separate labels
 * like the dot (UTS #46, 2.3). Between Japanese or Chinese characters they end a sentence, as
 * Chromium reads U+30FB there as a letter (`dangerous_pattern` in idn_spoof_checker.cc).
 */
export const visible = (text: string) =>
  text
    .replace(UNSEEN, "")
    .replace(STOP, (_stop, sentenceEnd) => (sentenceEnd ? "。" : "."))
    .normalize("NFKC")
    .trim();

/** The address a link's text shows, if the text is nothing but one. */
const shownAddress = (text: string): URL | null => {
  const shown = visible(text);
  if (/^https?:\/\//i.test(shown)) return parse(shown);
  const ending = ADDRESS.exec(shown)?.[1];
  if (!ending || FILE_ENDINGS.has(ending.toLowerCase())) return null;
  return parse(`http://${shown}`);
};

const bare = (host: string) => host.replace(/\.$/, "").replace(/^www\./, "");

const isIp = (host: string) => host.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(host);

/**
 * Derselbe Host, mit oder ohne „www.“, einer unter dem anderen („banking.sparkasse.de“), oder
 * dieselbe registrierte Domain („news.firma.de“ und „shop.firma.de“), geschätzt wie bei ähnlichen
 * Domains (lookalike.ts), damit beide Prüfungen mit „dieselbe Domain“ dasselbe meinen; Stalwart
 * vergibt `PHISHING` auch nur dann (`sld_or_default` in crates/spam-filter/src/analysis/html.rs).
 * Der Vergleich der Hosts bleibt, weil die Schätzung „www.gov.uk“ für einen eigenen Namen unter
 * „gov.uk“ hält. IP-Adressen haben keine registrierte Domain: „10.0.3.4“ ist nicht „192.168.3.4“.
 * Eine Endung, unter der jeder eine Adresse anlegt („github.io“), zeigt keinen Besitzer: Ein Host
 * darunter ist nicht dieselbe Seite.
 */
const sameSite = (a: string, b: string): boolean => {
  const [first, second] = [bare(a), bare(b)];
  // „http://./“ hat nach dem Punkt am Ende keinen Host; ein leerer läge sonst über jedem.
  if (!first || !second) return false;
  if (first !== second && (isOpenEnding(first) || isOpenEnding(second))) return false;
  return (
    within(first, second) ||
    within(second, first) ||
    (!isIp(first) && !isIp(second) && sameRegistered(first, second))
  );
};

const warningFor = (url: URL, text: string, safe: boolean): LinkWarning | null => {
  const shown = shownAddress(text);
  if (shown && !sameSite(shown.hostname, url.hostname))
    return { kind: "mismatch", shown: displayHost(shown.hostname.replace(/\.$/, "")).host };
  if (url.username || url.password || shown?.username || shown?.password)
    return { kind: "credentials" };
  if (isIp(url.hostname)) return { kind: "ip" };
  if (!safe) return { kind: "script" };
  return null;
};

/** The address of a web page; null for any other link. */
const parseWeb = (href: string): URL | null => {
  const url = parse(href);
  return url && ["http:", "https:"].includes(url.protocol) ? url : null;
};

/** The parts of a target for display, around the host as it is to be shown. */
const split = (url: URL, host: string) => {
  // "Applications should not render as clear text any data after the first colon" (3.2.1).
  const password = url.password ? ":•••" : "";
  const userinfo = url.username || url.password ? `${url.username}${password}@` : "";
  return {
    before: `${url.protocol}//${userinfo}`,
    host,
    after: `${url.port ? `:${url.port}` : ""}${url.pathname}${url.search}${url.hash}`,
  };
};

/** The target of a link to a web page and what is wrong with it; null for any other link. */
export const inspectLink = (href: string, text: string): LinkTarget | null => {
  const url = parseWeb(href);
  if (!url) return null;
  const { host, safe } = displayHost(url.hostname);
  return { ...split(url, host), warning: warningFor(url, text, safe) };
};

/**
 * Das Ziel eines Links, der sich nicht einschätzen ließ: der Host, wie der Browser ihn liest (in
 * ASCII), sonst die ganze Adresse. Er gilt als auffällig, damit er nicht ungefragt öffnet. Null für
 * `mailto:` und `tel:`, die auf keine Webseite führen, wie bei `inspectLink`.
 */
export const uncheckedLink = (href: string): LinkTarget | null => {
  if (["mailto:", "tel:"].includes(parse(href)?.protocol ?? "")) return null;
  const url = parseWeb(href);
  return {
    ...(url ? split(url, url.hostname) : { before: "", host: href, after: "" }),
    warning: { kind: "unchecked" },
  };
};
