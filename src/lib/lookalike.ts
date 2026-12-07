/**
 * Ähnliche Domains: ob eine fremde Domain nur so aussieht wie eine eigene oder die eines Partners
 * („weber-haustechnlk.de“, „weberhaustechnik.de“, „weber-haustechnik-de.com“, dieselbe mit
 * kyrillischem „е“). SPF, DKIM und DMARC helfen da nicht: Die Domain gehört dem Angreifer. Rein.
 */
import { CONFUSABLES } from "./confusables";
import { normalDomain } from "./external-hint";

/** Each character that looks like a run of ASCII letters or digits, to that run (lower case). */
const PROTOTYPE = new Map(
  Object.entries(CONFUSABLES).flatMap(([prototype, chars]) =>
    [...chars].map((char) => [char, prototype] as const),
  ),
);

/**
 * The skeleton of UTS #39 §4 (NFD, each character to its prototype, NFD again), of the text in
 * lower case: two texts with the same skeleton look alike ("wеber" with a Cyrillic е, "weber").
 */
export const skeleton = (text: string): string =>
  [...text.toLowerCase().normalize("NFD")]
    .map((char) => PROTOTYPE.get(char) ?? char)
    .join("")
    .normalize("NFD");

// Punycode (RFC 3492 §5, §6.2): the parameters for IDNA and the decoder of one label.
const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;

const adapt = (delta: number, points: number, first: boolean): number => {
  let rest = Math.floor(delta / (first ? 700 : 2));
  rest += Math.floor(rest / points);
  let k = 0;
  for (; rest > ((BASE - T_MIN) * T_MAX) / 2; k += BASE) rest = Math.floor(rest / (BASE - T_MIN));
  return k + Math.floor(((BASE - T_MIN + 1) * rest) / (rest + 38));
};

/** 0–25 for a–z, 26–35 for 0–9; BASE for anything else. */
const digitOf = (char: string): number =>
  /[a-z]/.test(char)
    ? char.charCodeAt(0) - 97
    : /[0-9]/.test(char)
      ? char.charCodeAt(0) - 22
      : BASE;

/** The part of a label after "xn--" in Unicode; undefined when it is no Punycode. */
const decodeLabel = (encoded: string): string | undefined => {
  const delimiter = Math.max(0, encoded.lastIndexOf("-"));
  const output = [...encoded.slice(0, delimiter)].map((char) => char.charCodeAt(0));
  let [code, bias, i] = [128, 72, 0];
  for (let at = delimiter > 0 ? delimiter + 1 : 0; at < encoded.length; ) {
    const before = i;
    for (let weight = 1, k = BASE; ; k += BASE) {
      const digit = digitOf(encoded[at++] ?? "");
      if (digit === BASE) return undefined;
      i += digit * weight;
      const threshold = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
      if (digit < threshold) break;
      weight *= BASE - threshold;
    }
    bias = adapt(i - before, output.length + 1, before === 0);
    code += Math.floor(i / (output.length + 1));
    i %= output.length + 1;
    if (code > 0x10ffff) return undefined;
    output.splice(i++, 0, code);
  }
  return output.length ? String.fromCodePoint(...output) : undefined;
};

/** A domain in Unicode (RFC 5890), lower case: "xn--mller-kva.de" is "müller.de". */
export const unicodeDomain = (domain: string): string =>
  normalDomain(domain)
    .split(".")
    .map((label) => (label.startsWith("xn--") ? (decodeLabel(label.slice(4)) ?? label) : label))
    .join(".")
    .normalize("NFC");

/**
 * Second levels under which a name is registered one level further down ("firma.co.uk"). A
 * guess without the Public Suffix List, enough for the endings mail mostly comes from.
 */
const SECOND_LEVEL = new Set(["ac", "co", "com", "edu", "gov", "gv", "ne", "net", "or", "org"]);

/** The name a domain is registered under and that name with its ending. */
const registered = (domain: string): { name: string; domain: string } | undefined => {
  const labels = domain.split(".");
  if (labels.length < 2) return undefined;
  const at = labels.length - (labels.length > 2 && SECOND_LEVEL.has(labels.at(-2)!) ? 3 : 2);
  return { name: labels[at]!, domain: labels.slice(at).join(".") };
};

/** Edits (insert, delete, replace, swap two neighbours) between two texts (Damerau-Levenshtein, OSA). */
const editDistance = (a: string[], b: string[]): number => {
  const rows = a.map(() => Array<number>(b.length + 1).fill(0));
  const at = (i: number, j: number): number => (i < 0 ? j + 1 : j < 0 ? i + 1 : rows[i]![j]!);
  a.forEach((x, i) => {
    b.forEach((y, j) => {
      const swapped = i > 0 && j > 0 && x === b[j - 1] && a[i - 1] === y;
      rows[i]![j] = Math.min(
        at(i - 1, j) + 1,
        at(i, j - 1) + 1,
        at(i - 1, j - 1) + (x === y ? 0 : 1),
        swapped ? at(i - 2, j - 2) + 1 : Number.POSITIVE_INFINITY,
      );
    });
  });
  return a.length && b.length ? at(a.length - 1, b.length - 1) : a.length + b.length;
};

/** Shorter names are too alike by chance ("web" and "weber"). */
const MIN_NAME = 5;

/** A domain's registered name and that name with its ending as skeletons, and its length. */
const lookOf = (domain: string) => {
  const found = registered(domain);
  return (
    found && {
      whole: skeleton(domain),
      name: skeleton(found.name),
      domain: skeleton(found.domain),
      length: [...found.name].length,
    }
  );
};

/**
 * Whether a foreign domain looks like a shielded one, compared as skeletons: the same, or the
 * shielded one inside it ("weber-haustechnik.de.example.com"), or, from five characters of the
 * name on, a name at most one edit away (two from nine on), without hyphens, or with a word
 * before or after it, under any ending.
 */
const resembles = (foreign: string, shielded: string): boolean => {
  const [mine, theirs] = [lookOf(foreign), lookOf(shielded)];
  if (!mine || !theirs) return false;
  if (mine.domain === theirs.domain || `.${mine.whole}.`.includes(`.${theirs.domain}.`))
    return true;
  if (theirs.length < MIN_NAME) return false;
  const plain = (text: string) => text.replaceAll("-", "");
  return (
    editDistance([...mine.name], [...theirs.name]) <= (theirs.length >= 9 ? 2 : 1) ||
    plain(mine.name) === plain(theirs.name) ||
    `-${mine.name}-`.includes(`-${theirs.name}-`)
  );
};

/**
 * The shielded domain (own or partner, in Unicode) a foreign domain looks like, or undefined. A
 * shielded domain itself, one below it and one under the same registered name are no lookalikes.
 */
export const lookalikeOf = (domain: string, shielded: readonly string[]): string | undefined => {
  const foreign = unicodeDomain(domain);
  const own = shielded.map(unicodeDomain);
  const sameOwner = (other: string) =>
    foreign === other ||
    foreign.endsWith(`.${other}`) ||
    registered(foreign)?.domain === registered(other)?.domain;
  if (!registered(foreign) || own.some(sameOwner)) return undefined;
  return own.find((other) => resembles(foreign, other));
};
