/**
 * Ähnliche Domains: ob eine fremde Domain nur so aussieht wie eine eigene oder die eines Partners
 * („weber-haustechnlk.de“, „weberhaustechnik.de“, „weber-haustechnik-de.com“, dieselbe mit
 * kyrillischem „е“). SPF, DKIM und DMARC helfen da nicht: Die Domain gehört dem Angreifer. Rein.
 */
import { CONFUSABLES } from "./confusables";
import { normalDomain } from "./external-hint";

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
  let rest = Math.floor(delta / (first ? 700 : 2));
  rest += Math.floor(rest / points);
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

/** Der Teil eines Labels nach „xn--“ in Unicode; undefined, wenn er kein Punycode ist. */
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

/** Eine Domain in Unicode (RFC 5890), klein geschrieben: „xn--mller-kva.de“ ist „müller.de“. */
export const unicodeDomain = (domain: string): string =>
  normalDomain(domain)
    .split(".")
    .map((label) => (label.startsWith("xn--") ? (decodeLabel(label.slice(4)) ?? label) : label))
    .join(".")
    .normalize("NFC");

/**
 * Zweite Ebenen, unter denen ein Name eine Ebene tiefer registriert ist („firma.co.uk“). Eine
 * Schätzung ohne Public Suffix List, genug für die Endungen, von denen Mail meist kommt.
 */
const SECOND_LEVEL = new Set(["ac", "co", "com", "edu", "gov", "gv", "ne", "net", "or", "org"]);

/**
 * Endungen, unter denen jeder selbst eine Adresse anlegt: Hoster wie im privaten Teil der Public
 * Suffix List, britische zweite Ebenen, die SECOND_LEVEL nicht kennt, und als eigene Ergänzung
 * SharePoint (nicht in der Liste). Darunter ist jeder Name eine eigene Domain („bank.github.io“
 * und „evil.github.io“ gehören verschiedenen Leuten); unter „sch.uk“ erst eine Ebene tiefer
 * („*.sch.uk“: „schule.kreis.sch.uk“). Nur eine Auswahl; unter anderen solchen Endungen gelten
 * zwei Namen weiter als eine Domain.
 */
const OPEN_ENDINGS = new Set([
  ...["github.io", "pages.dev", "workers.dev", "web.app", "firebaseapp.com", "netlify.app"],
  ...["vercel.app", "herokuapp.com", "blogspot.com", "azurewebsites.net", "myshopify.com"],
  ...["sharepoint.com", "me.uk", "ltd.uk", "plc.uk", "sch.uk"],
]);

/** Labels der Endung einer Domain, die kein Name ist: 1 („de“), 2 („co.uk“, „github.io“), 3 („kent.sch.uk“). */
const endingLength = (labels: readonly string[]): number => {
  const last = labels.slice(-2).join(".");
  const deeper = SECOND_LEVEL.has(labels.at(-2)!) || OPEN_ENDINGS.has(last);
  return Math.min(labels.length - 1, last === "sch.uk" ? 3 : deeper ? 2 : 1);
};

/** Ob eine Domain selbst eine Endung ist, unter der jeder eine Adresse anlegt („github.io“, „sch.uk“, „kent.sch.uk“). */
export const isOpenEnding = (domain: string): boolean => {
  const labels = domain.split(".");
  const ending = labels.slice(-2).join(".");
  return (
    OPEN_ENDINGS.has(ending) &&
    (labels.length === 2 || (ending === "sch.uk" && labels.length === 3))
  );
};

/** Der Name, unter dem eine Domain registriert ist, und dieser Name mit Endung. */
export const registered = (domain: string): { name: string; domain: string } | undefined => {
  const labels = domain.split(".");
  if (labels.length < 2) return undefined;
  const at = labels.length - 1 - endingLength(labels);
  // OneDrive eines Mandanten liegt unter „firma-my.sharepoint.com“, SharePoint unter „firma.sharepoint.com“.
  const name =
    labels.slice(-2).join(".") === "sharepoint.com" && /.-my$/.test(labels[at]!)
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
