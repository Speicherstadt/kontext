/**
 * Ähnliche Domains: ob eine fremde Domain nur so aussieht wie eine eigene oder die eines Partners
 * („weber-haustechnlk.de“, „weberhaustechnik.de“, „weber-haustechnik-de.com“, dieselbe mit
 * kyrillischem „е“). SPF, DKIM und DMARC helfen da nicht: Die Domain gehört dem Angreifer. Rein.
 */
import { CONFUSABLES } from "./confusables";
import { asciiDomain, normalDomain } from "./external-hint";
import { MAX_PUNYCODE } from "./idn";
import { PSL_EXCEPTIONS, PSL_ICANN, PSL_PRIVATE, PSL_WILDCARDS } from "./public-suffix";

const pslSet = (chunks: readonly string[]): Set<string> =>
  new Set(chunks.flatMap((chunk) => chunk.split("|")));

const PSL_PRIVATE_SET = pslSet(PSL_PRIVATE);
const PSL_EXACT_SET = pslSet([...PSL_ICANN, ...PSL_PRIVATE]);
const PSL_WILDCARD_SET = pslSet(PSL_WILDCARDS);
const PSL_EXCEPTION_SET = pslSet(PSL_EXCEPTIONS);

const deepest = (rules: Iterable<string>, beyond = 0): number =>
  [...rules].reduce((most, rule) => Math.max(most, rule.split(".").length + beyond), 0);

/**
 * So viele Labels deckt die längste Regel der Liste; bei einer Wildcard zählt das Label unter
 * ihrer Basis mit. Eine Endung mit mehr Labels trifft keine Regel.
 */
const DEEPEST_RULE = Math.max(
  deepest(PSL_EXACT_SET),
  deepest(PSL_EXCEPTION_SET),
  deepest(PSL_WILDCARD_SET, 1),
);

/** Jedes Zeichen, das wie ASCII-Buchstaben oder -Ziffern aussieht, auf diese (klein geschrieben). */
const PROTOTYPE = new Map(
  Object.entries(CONFUSABLES).flatMap(([prototype, chars]) =>
    [...chars].map((char) => [char, prototype] as const),
  ),
);

/** Die Zeichen des klein geschriebenen Texts (NFD), jedes als sein Prototyp („m“ als „rn“). */
const glyphs = (text: string): string[] =>
  [...text.toLowerCase().normalize("NFD")].map((char) => PROTOTYPE.get(char) ?? char);

/**
 * Das Skeleton nach UTS #39 §4 (NFD, jedes Zeichen auf seinen Prototyp, wieder NFD) des klein
 * geschriebenen Texts: Texte mit gleichem Skeleton sehen gleich aus („wеber“ mit kyrillischem е, „weber“).
 */
export const skeleton = (text: string): string => glyphs(text).join("").normalize("NFD");

// Punycode (RFC 3492 §5, §6.2): die Parameter für IDNA und der Decoder eines Labels.
const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;

const adapt = (delta: number, points: number, first: boolean): number => {
  // let: delta aus RFC 3492 §6.1; die Schleife unten teilt es, bis es unter der Schwelle liegt.
  let rest = Math.floor(delta / (first ? 700 : 2));
  rest += Math.floor(rest / points);
  // let: k aus RFC 3492 §6.1, zählt die Schritte der Schleife; sie steht hier wie im Pseudocode.
  let k = 0;
  for (; rest > ((BASE - T_MIN) * T_MAX) / 2; k += BASE) rest = Math.floor(rest / (BASE - T_MIN));
  return k + Math.floor(((BASE - T_MIN + 1) * rest) / (rest + 38));
};

/** 0–25 für a–z, 26–35 für 0–9; BASE für alles andere. */
const digitOf = (char: string): number =>
  /[a-z]/.test(char)
    ? char.charCodeAt(0) - 97
    : /[0-9]/.test(char)
      ? char.charCodeAt(0) - 22
      : BASE;

/**
 * Der Teil eines Labels nach „xn--“ in Unicode; undefined, wenn er kein Punycode oder länger ist,
 * als ein Label sein darf (`MAX_PUNYCODE`).
 */
const decodeLabel = (encoded: string): string | undefined => {
  if (encoded.length > MAX_PUNYCODE) return undefined;
  const delimiter = Math.max(0, encoded.lastIndexOf("-"));
  const output = [...encoded.slice(0, delimiter)].map((char) => char.charCodeAt(0));
  // let: Codepunkt, bias und Stelle in der Ausgabe (n, bias, i in RFC 3492 §6.2), die jede
  // gelesene Zahl fortschreibt.
  let [code, bias, i] = [128, 72, 0];
  // let: Cursor über die Ziffern; die zwei Schleifen folgen dem Pseudocode aus §6.2 und lesen
  // klarer als ein Fold über diesen Stand.
  for (let at = delimiter > 0 ? delimiter + 1 : 0; at < encoded.length; ) {
    const before = i;
    // let: Gewicht der nächsten Ziffer und k aus §6.2, beide wachsen je Ziffer; die Schleife endet
    // an der Ziffer unter der Schwelle.
    for (let weight = 1, k = BASE; ; k += BASE) {
      const digit = digitOf(encoded[at++] ?? "");
      if (digit === BASE) return undefined;
      i += digit * weight;
      // RFC 3492 §6.2 und §6.4: bei Überlauf scheitern; genau zählt eine Zahl bis MAX_SAFE_INTEGER.
      if (i > Number.MAX_SAFE_INTEGER) return undefined;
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
  return output.length
    ? output.map((codePoint) => String.fromCodePoint(codePoint)).join("")
    : undefined;
};

/** Eine Domain in Unicode (RFC 5890), klein geschrieben: „xn--mller-kva.de“ ist „müller.de“. */
export const unicodeDomain = (domain: string): string =>
  normalDomain(domain)
    .split(".")
    .map((label) => (label.startsWith("xn--") ? (decodeLabel(label.slice(4)) ?? label) : label))
    .join(".")
    .normalize("NFC");

/**
 * Länge der öffentlichen Endung nach dem Algorithmus der Public Suffix List (ICANN- und privater
 * Teil, https://publicsuffix.org/list/): Ausnahmen (`!www.ck` → `ck`) gewinnen vor allen anderen
 * Regeln, sonst die längste passende Regel (exakt oder Wildcard `*.sch.uk`, auch `sch.uk` selbst),
 * ohne Treffer die TLD (1). SharePoint steht nicht in der Liste, gilt aber als eigene Ergänzung.
 * Geprüft werden nur Endungen bis zur Länge der längsten Regel (`DEEPEST_RULE`).
 */
const publicSuffixLength = (labels: readonly string[]): number => {
  if (labels.length >= 2 && labels.slice(-2).join(".") === "sharepoint.com") return 2;
  const longest = Math.min(labels.length, DEEPEST_RULE);
  const counts = Array.from({ length: longest }, (_, i) => longest - i);
  const suffix = (count: number) => labels.slice(-count).join(".");
  const exception = counts.find((count) => PSL_EXCEPTION_SET.has(suffix(count)));
  if (exception !== undefined) return exception - 1;
  return (
    counts.find(
      (count) =>
        PSL_EXACT_SET.has(suffix(count)) ||
        PSL_WILDCARD_SET.has(suffix(count)) ||
        (count >= 2 && PSL_WILDCARD_SET.has(suffix(count - 1))),
    ) ?? 1
  );
};

/** Britische ICANN-Endungen ohne eigene Website, wie sie link-check.ts als offene Endung zählt. */
const ICANN_OPEN = new Set(["me.uk", "ltd.uk", "plc.uk"]);

/**
 * Ob eine Domain selbst eine offene Endung ist, unter der jeder eine Adresse anlegt (privater Teil
 * der PSL wie „github.io“ oder „duckdns.org“, Wildcard-Endungen wie „sch.uk“ / „kent.sch.uk“,
 * britische Endungen ohne eigene Website sowie „sharepoint.com“). „service.gov.uk“ steht im
 * privaten Teil der PSL nur für Cookie-Isolation zwischen Behördendiensten unter „gov.uk“.
 */
export const isOpenEnding = (domain: string): boolean => {
  const ascii = asciiDomain(normalDomain(domain));
  const labels = ascii.split(".");
  if (labels.length < 2 || ascii === "service.gov.uk") return false;
  if (
    ascii === "sharepoint.com" ||
    ICANN_OPEN.has(ascii) ||
    PSL_PRIVATE_SET.has(ascii) ||
    PSL_WILDCARD_SET.has(ascii)
  )
    return true;
  return !PSL_EXCEPTION_SET.has(ascii) && PSL_WILDCARD_SET.has(labels.slice(1).join("."));
};

/** Der Name, unter dem eine Domain registriert ist, und dieser Name mit Endung (nach der PSL). */
export const registered = (domain: string): { name: string; domain: string } | undefined => {
  const labels = domain.split(".");
  if (labels.length < 2) return undefined;
  const asciiLabels = asciiDomain(domain).split(".");
  const suffixLen = publicSuffixLength(asciiLabels);
  if (labels.length <= suffixLen) return undefined;
  const at = labels.length - 1 - suffixLen;
  // OneDrive eines Mandanten liegt unter „firma-my.sharepoint.com“, SharePoint unter „firma.sharepoint.com“.
  const name =
    asciiLabels.slice(-2).join(".") === "sharepoint.com" && /.-my$/.test(labels[at]!)
      ? labels[at]!.slice(0, -3)
      : labels[at]!;
  return { name, domain: [name, ...labels.slice(at + 1)].join(".") };
};

/**
 * Ob zwei Domains dieselbe registrierte Domain haben („news.firma.de“ und „bounce.firma.de“); die
 * eine Stelle für „dieselbe Domain“ bei ähnlichen Domains, Links und der Absenderprüfung.
 */
export const sameRegistered = (a: string, b: string): boolean => {
  const mine = registered(a)?.domain;
  return mine !== undefined && mine === registered(b)?.domain;
};

/** Änderungen (einfügen, löschen, ersetzen, Nachbarn tauschen) zwischen zwei Texten (Damerau-Levenshtein, OSA). */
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

/** Kürzere Namen ähneln sich zu oft zufällig („web“ und „weber“). */
const MIN_NAME = 5;

/** Registrierter Name einer Domain und Name mit Endung als Skeleton, dazu die Länge des Namens. */
const lookOf = (domain: string) => {
  const found = registered(domain);
  return (
    found && {
      whole: skeleton(domain),
      name: skeleton(found.name),
      glyphs: glyphs(found.name),
      domain: skeleton(found.domain),
      length: [...found.name].length,
    }
  );
};

/**
 * Ob eine fremde Domain einer geschützten ähnelt, als Skeleton verglichen: gleich, oder die
 * geschützte steckt in ihr („weber-haustechnik.de.example.com“), oder, ab fünf Zeichen Name, ein
 * Name höchstens eine Änderung entfernt (ab neun zwei), ohne Bindestriche oder mit einem Wort
 * davor oder dahinter, unter jeder Endung.
 */
const resembles = (foreign: string, shielded: string): boolean => {
  const [mine, theirs] = [lookOf(foreign), lookOf(shielded)];
  if (!mine || !theirs) return false;
  if (mine.domain === theirs.domain || `.${mine.whole}.`.includes(`.${theirs.domain}.`))
    return true;
  if (theirs.length < MIN_NAME) return false;
  const plain = (text: string) => text.replaceAll("-", "");
  // Zeichenweise verglichen zählt ein gestrichenes „m“ einmal, im Skeleton als „rn“ zweimal.
  const changes = Math.min(
    editDistance([...mine.name], [...theirs.name]),
    editDistance(mine.glyphs, theirs.glyphs),
  );
  return (
    changes <= (theirs.length >= 9 ? 2 : 1) ||
    plain(mine.name) === plain(theirs.name) ||
    `-${mine.name}-`.includes(`-${theirs.name}-`)
  );
};

/** Ob eine Domain eine andere ist oder darunter liegt, wie geschrieben verglichen. */
export const within = (domain: string, other: string): boolean =>
  domain === other || domain.endsWith(`.${other}`);

/** Ob eine Domain eine der Liste ist oder darunter liegt, in ASCII- wie in Unicode-Form. */
export const withinAny = (domain: string, list: readonly string[]): boolean => {
  const name = unicodeDomain(domain);
  return list.map(unicodeDomain).some((other) => within(name, other));
};

/**
 * Die geschützte Domain (eigene oder Partner, in Unicode), der eine fremde ähnelt, sonst undefined.
 * Eine geschützte Domain selbst, eine darunter und eine mit demselben registrierten Namen ähneln
 * nicht, ebenso wenig eine vertrauenswürdige (`trusted`, #448) und eine darunter.
 */
export const lookalikeOf = (
  domain: string,
  shielded: readonly string[],
  trusted: readonly string[] = [],
): string | undefined => {
  const foreign = unicodeDomain(domain);
  const own = shielded.map(unicodeDomain);
  const sameOwner = (other: string) =>
    withinAny(foreign, [other]) || sameRegistered(foreign, other);
  if (!registered(foreign) || own.some(sameOwner) || withinAny(foreign, trusted)) return undefined;
  return own.find((other) => resembles(foreign, other));
};
