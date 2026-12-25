/**
 * Ähnliche Domains: ob eine fremde Domain nur so aussieht wie eine eigene oder die eines Partners
 * („weber-haustechnlk.de“, „weberhaustechnik.de“, „weber-haustechnik-de.com“, dieselbe mit
 * kyrillischem „е“). SPF, DKIM und DMARC helfen da nicht: Die Domain gehört dem Angreifer. Rein.
 */
import { CONFUSABLES } from "./confusables";
import { asciiDomain, normalDomain } from "./external-hint";
import { decodeALabel, decodePunycode, isTooLong } from "./idn";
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

/** Eine Domain (`normalDomain`), jedes Label mit „xn--“ durch `decode`; bei null bleibt es stehen. */
const decoded = (name: string, decode: (label: string) => string | null): string =>
  name
    .split(".")
    .map((label) => (label.startsWith("xn--") && decode(label)) || label)
    .join(".")
    .normalize("NFC");

/**
 * Eine Domain in Unicode (RFC 5890), klein geschrieben: „xn--mller-kva.de“ ist „müller.de“. Was kein
 * A-Label ist, bleibt stehen, ebenso eine Domain, die länger ist, als sie sein darf; immer in NFC.
 */
export const unicodeDomain = (domain: string): string => {
  const name = normalDomain(domain).normalize("NFC");
  return isTooLong(name) ? name : decoded(name, decodeALabel);
};

/**
 * Wie eine Domain sich liest, auch wo ein Label mit „xn--“ kein A-Label ist, und in jeder Länge; nur
 * zum Vergleichen. Was kein Punycode ist, liest sich wie der Teil vor dem Trenner (RFC 3492 §3.1).
 */
const readDomain = (domain: string): string =>
  decoded(normalDomain(domain), (label) => {
    const encoded = label.slice(4);
    return decodePunycode(encoded) ?? encoded.replace(/-[^-]*$/, "");
  });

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

/** Ob es diese Endung gibt, auch wenn die Liste nur Regeln darunter hat (`*.ck`). */
export const isEnding = (label: string): boolean => {
  const ascii = asciiDomain(label.toLowerCase());
  return PSL_EXACT_SET.has(ascii) || PSL_WILDCARD_SET.has(ascii);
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

/** Die geschützte Domain, der eine fremde ähnelt, ohne die vertrauenswürdigen (`lookalikeOf`). */
const compare = (domain: string, shielded: readonly string[]): string | undefined => {
  const foreign = unicodeDomain(domain);
  const own = shielded.map(unicodeDomain);
  const sameOwner = (other: string) =>
    withinAny(foreign, [other]) || sameRegistered(foreign, other);
  if (!registered(foreign) || own.some(sameOwner)) return undefined;
  // Meist dasselbe; dann nur einmal verglichen.
  const looks = [...new Set([foreign, readDomain(domain)])];
  return own.find((other) => looks.some((look) => resembles(look, other)));
};

const COMPARED = new WeakMap<readonly string[], Map<string, string | undefined>>();

/**
 * Jede Domain einmal je Liste verglichen: Die Liste kommt gemerkt aus `useShieldedDomains`, gefragt
 * wird aber für jede fremde Zeile bei jedem Render, für die Marke und für das Logo.
 */
const compared = (domain: string, shielded: readonly string[]): string | undefined => {
  const known = COMPARED.get(shielded) ?? new Map<string, string | undefined>();
  COMPARED.set(shielded, known);
  if (!known.has(domain)) known.set(domain, compare(domain, shielded));
  return known.get(domain);
};

/**
 * Die geschützte Domain (eigene oder Partner, in Unicode), der eine fremde ähnelt, sonst undefined.
 * Eine geschützte Domain selbst, eine darunter und eine mit demselben registrierten Namen ähneln
 * nicht, ebenso wenig eine vertrauenswürdige (`trusted`, #448) und eine darunter. Verglichen wird auch,
 * wie sie sich liest (`readDomain`).
 */
export const lookalikeOf = (
  domain: string,
  shielded: readonly string[],
  trusted: readonly string[] = [],
): string | undefined => (withinAny(domain, trusted) ? undefined : compared(domain, shielded));
