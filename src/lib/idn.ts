/**
 * Internationalized domain names for display: the browser's URL parser gives a host only in its
 * ASCII form ("xn--mller-kva.de"); this turns it back into Unicode where that is safe to show,
 * and keeps the ASCII form where the Unicode one could pass for another domain. Pure.
 */

import { ALLOWED_IN_IDENTIFIERS } from "./identifier-status";

/** The parameters of Punycode for IDNA (RFC 3492, section 5). */
const BASE = 36;
const TMIN = 1;
const TMAX = 26;
const SKEW = 38;
const DAMP = 700;

/** Bias adaptation (RFC 3492, section 6.1). */
const adapt = (delta: number, points: number, first: boolean): number => {
  // let: delta aus RFC 3492 §6.1; die Schleife unten teilt es, bis es unter der Schwelle liegt.
  let d = first ? Math.floor(delta / DAMP) : delta >> 1;
  d += Math.floor(d / points);
  // let: k aus RFC 3492 §6.1, zählt die Schritte der Schleife; sie steht hier wie im Pseudocode.
  let k = 0;
  for (; d > ((BASE - TMIN) * TMAX) >> 1; k += BASE) d = Math.floor(d / (BASE - TMIN));
  return k + Math.floor(((BASE - TMIN + 1) * d) / (d + SKEW));
};

/** "a"–"z" are 0–25, "0"–"9" are 26–35, either case (RFC 3492, section 5); else `BASE`. */
const digitOf = (char: string): number => {
  const code = char.toLowerCase().charCodeAt(0);
  if (code >= 97 && code <= 122) return code - 97;
  if (code >= 48 && code <= 57) return code - 22;
  return BASE;
};

/**
 * Wie lang ein Label nach „xn--“ höchstens ist: Ein Label hat 63 Zeichen oder weniger (RFC 1035
 * §2.3.4), „the portion of an XN-label derived from the Punycode algorithm is limited to no more
 * than 59 ASCII characters“ (RFC 5890 §2.3.1).
 */
const MAX_PUNYCODE = 59;

/**
 * Decodes one Punycode label without its "xn--" (RFC 3492, section 6.2); null if it is none or
 * longer than a label may be.
 */
export const decodePunycode = (input: string): string | null => {
  if (input.length > MAX_PUNYCODE) return null;
  // §6.2: Der Trenner zählt nur nach mindestens einem Basiszeichen; ein „-“ am Anfang ist keine Ziffer.
  const end = Math.max(input.lastIndexOf("-"), 0);
  const output = [...input.slice(0, end)].map((char) => char.codePointAt(0) ?? 0);
  if (output.some((code) => code >= 0x80)) return null;
  // let: Codepunkt (n in RFC 3492 §6.2), wächst mit jeder gelesenen Zahl.
  let n = 0x80;
  // let: Stelle in der Ausgabe (i in §6.2), läuft über alle Zahlen weiter.
  let i = 0;
  // let: bias aus §6.2, nach jeder Zahl neu angepasst.
  let bias = 72;
  // let: Cursor über die Ziffern; die zwei Schleifen folgen dem Pseudocode aus §6.2 und lesen
  // klarer als ein Fold über diesen Stand.
  for (let pos = end && end + 1; pos < input.length; ) {
    const old = i;
    // let: Gewicht der nächsten Ziffer (w in §6.2), wächst je Ziffer einer Zahl.
    let weight = 1;
    // let: k aus §6.2, steigt je Ziffer; die Schleife endet an der Ziffer unter der Schwelle.
    for (let k = BASE; ; k += BASE) {
      if (pos >= input.length) return null;
      const digit = digitOf(input[pos++] ?? "");
      if (digit >= BASE) return null;
      i += digit * weight;
      // RFC 3492 §6.2 und §6.4: bei Überlauf scheitern; genau zählt eine Zahl bis MAX_SAFE_INTEGER.
      if (i > Number.MAX_SAFE_INTEGER) return null;
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
      if (digit < t) break;
      weight *= BASE - t;
    }
    bias = adapt(i - old, output.length + 1, old === 0);
    n += Math.floor(i / (output.length + 1));
    i %= output.length + 1;
    if (n > 0x10ffff) return null;
    output.splice(i++, 0, n);
  }
  return output.map((code) => String.fromCodePoint(code)).join("");
};

/**
 * Zeichen, die beim Kodieren zu anderen werden oder wegfallen (UTS #46 bildet sie wie NFKC_Casefold
 * ab): Großbuchstaben, breite Formen, unsichtbare; dazu „。“, das ein Punkt wird (§2.3). Die vier
 * Ausnahmen lässt IDNA2008 gelten (UTS #46 §1.3.2, Deviations).
 */
const MAPPED = /[^\P{Changes_When_NFKC_Casefolded}ßς\u200c\u200d]|\u3002/u;

/**
 * Was in keinem Label steht, auch wenn das Kodieren daran nichts ändert: ein kombinierendes Zeichen
 * am Anfang (RFC 5891 §4.2.3.2) und „·“ anders als zwischen zwei l (RFC 5892 A.3).
 */
const MISPLACED = /^\p{M}|(?<!l)\u00b7|\u00b7(?!l)/u;

/**
 * Ein Label mit „xn--“ in Unicode; null, wenn es kein A-Label ist: Dekodiert muss es Zeichen
 * außerhalb von ASCII haben und kodiert wieder dasselbe Label ergeben (RFC 5891 §5.3). Zu jedem
 * Text gehört genau ein Punycode, also reicht es, dass das Kodieren am Text nichts ändert (NFC,
 * kein Zeichen aus `MAPPED`). Dazu steht jedes Zeichen, wo es darf (`MISPLACED`).
 */
export const decodeALabel = (label: string): string | null => {
  const text = decodePunycode(label.toLowerCase().slice(4));
  const valid = text && /\P{ASCII}/u.test(text) && text === text.normalize("NFC");
  return valid && !MAPPED.test(text) && !MISPLACED.test(text) ? text : null;
};

/** So viele Zeichen hat ein Host höchstens (RFC 1035 §2.3.4: 255 Oktette), ohne Punkt am Ende. */
const MAX_HOST = 253;

export const isTooLong = (host: string): boolean => host.replace(/\.$/, "").length > MAX_HOST;

/** The scripts a label may be written in, for UTS #39's restriction levels. */
const SCRIPTS = (
  "Latin Greek Cyrillic Armenian Hebrew Arabic Syriac Thaana Devanagari Bengali Gurmukhi " +
  "Gujarati Oriya Tamil Telugu Kannada Malayalam Sinhala Thai Lao Tibetan Myanmar Georgian " +
  "Hangul Ethiopic Cherokee Khmer Mongolian Hiragana Katakana Bopomofo Han"
)
  .split(" ")
  .map((name) => ({ name, pattern: new RegExp(`\\p{Script_Extensions=${name}}`, "u") }));

/** Digits, hyphens and marks go with any script (UTS #39, section 5.1). */
const ANY_SCRIPT = /[\p{Script_Extensions=Common}\p{Script_Extensions=Inherited}]/u;

/**
 * "Highly Restrictive" (UTS #39, section 5.2), the level Chromium shows Unicode at: one script,
 * or Latin with the scripts of one CJK language.
 */
const ALLOWED_MIXES = [
  ["Latin", "Han", "Hiragana", "Katakana"],
  ["Latin", "Han", "Bopomofo"],
  ["Latin", "Han", "Hangul"],
];

const scriptsOf = (char: string): string[] =>
  SCRIPTS.filter(({ pattern }) => pattern.test(char)).map(({ name }) => name);

/**
 * The identifier profile every restriction level presupposes (UTS #39, 5.2: a character outside
 * it makes a string "Unrestricted"): Identifier_Status=Allowed (3.1), as in Chromium
 * (identifier-status.ts). Keeps out symbols UTS #46 lets into a host (NV8) that read as something
 * else, such as U+2215 DIVISION SLASH in "sparkasse.de∕login.evil.net", and letters that pass
 * for Latin ones, such as U+0251 in "pɑypal.com" or the small capitals of "ᴘᴀʏᴘᴀʟ.com".
 */
const highlyRestrictive = (label: string): boolean => {
  if (!ALLOWED_IN_IDENTIFIERS.test(label)) return false;
  const chars = [...label].filter((char) => !ANY_SCRIPT.test(char)).map(scriptsOf);
  if (chars.some((scripts) => scripts.length === 0)) return false;
  const covered = (allowed: string[]) =>
    chars.every((scripts) => scripts.some((script) => allowed.includes(script)));
  return SCRIPTS.some(({ name }) => covered([name])) || ALLOWED_MIXES.some(covered);
};

/**
 * Scripts with letters that look like Latin ones, and the TLDs where a label made only of those
 * is at home; from Chromium's `kWholeScriptConfusables` (idn_spoof_checker.cc).
 */
const LOOKALIKES = [
  ["Cyrillic", "аысԁеԍһіюкјӏморԗԛѕтџԝхуъьҽпгѵѡ", "bg by kz ru su ua uz"],
  ["Armenian", "ագզէլհյոսւօՙ", "am"],
  ["Ethiopic", "ሀሠሰስበነተከዐዕዘጠፐꬅ", "er et"],
  ["Georgian", "იოყძხჽჿ", "ge"],
  ["Greek", "αικνρυωηοτ", "gr"],
  ["Hebrew", "דוחיןסװײ׳ﬦ", "il"],
  ["Bengali", "০৭", ""],
  ["Devanagari", "ऽ०ॱ", ""],
  ["Gujarati", "ડટ૦૧", ""],
  ["Gurmukhi", "੦੧", ""],
  ["Kannada", "ಽ೦೧", ""],
  ["Malayalam", "ടഠധനറ൦", ""],
  ["Oriya", "ଠ୦୮", ""],
  ["Tamil", "டப௦", ""],
  ["Telugu", "౦౧", ""],
  ["Myanmar", "ခဂငထပဝ၀၂ၔၜ\u1090\u1091\u1095\u1096\u1097", "mm"],
  // Chromium's list outside Linux, where these look alike in every font.
  ["Thai", "บพเแ๐", "th"],
].map(([script, latinLike, tlds]) => ({
  letters: new RegExp(`\\p{Script=${script}}`, "u"),
  latinLike: latinLike ?? "",
  // No list is no TLD, not the empty one after a trailing dot ("ടഠ.com.").
  tlds: tlds ? tlds.split(" ") : [],
}));

/** Words made of such letters that are no spoof (Chromium's `kAllowedWholeScriptConfusableWords`). */
const ALLOWED_WORDS = new Set(
  "секс как коса курс парк такий укроп сахарок покраска театр астро пхукет мотокар".split(" "),
);

/**
 * A label whose letters of one script all look Latin ("аррӏе" in Cyrillic), outside a TLD of
 * that script (Chromium's `IsLabelWholeScriptConfusableForScript`).
 */
const wholeScriptConfusable = (label: string, tld: string, asciiTld: string): boolean =>
  !ALLOWED_WORDS.has(label) &&
  LOOKALIKES.some(({ letters, latinLike, tlds }) => {
    const own = [...label].filter((char) => letters.test(char));
    return (
      own.length > 0 &&
      own.every((char) => latinLike.includes(char)) &&
      ![...tld].some((char) => letters.test(char)) &&
      !tlds.includes(asciiTld)
    );
  });

/**
 * The Katakana middle dot (U+30FB) reads as a dot; Chromium allows it only between Japanese
 * characters (its `dangerous_pattern` in idn_spoof_checker.cc).
 */
const LOOSE_MIDDLE_DOT =
  /[^\p{scx=Katakana}\p{scx=Hiragana}\p{scx=Han}]\u30fb|\u30fb[^\p{scx=Katakana}\p{scx=Hiragana}\p{scx=Han}]|^\u30fb|\u30fb$/u;

/**
 * Katakana and CJK ideographs that read as a slash ("ノ", "ソ", "ゾ", "ン", "丶", "乀", "乁", "丿"):
 * Chromium allows them only next to Japanese or Chinese on at least one side (its
 * `dangerous_pattern` in idn_spoof_checker.cc); "sparkasse.deノlogin" reads as a path.
 */
const SLASH_LOOKALIKE =
  /[^\p{scx=Katakana}\p{scx=Hiragana}\p{scx=Han}][\u30ce\u30f3\u30bd\u30be\u4e36\u4e40\u4e41\u4e3f][^\p{scx=Katakana}\p{scx=Hiragana}\p{scx=Han}]/u;

/**
 * A host for display: in Unicode if every label is safe to show so, else as the browser gave it
 * (ASCII, "xn--…"). `safe` is false when a label mixes scripts, could pass for Latin or is no
 * A-label, and for a host longer than a host may be, which is not decoded.
 */
export const displayHost = (asciiHost: string): { host: string; safe: boolean } => {
  if (isTooLong(asciiHost)) return { host: asciiHost, safe: false };
  const ascii = asciiHost.split(".");
  const labels = ascii.map((label) =>
    label.toLowerCase().startsWith("xn--") ? decodeALabel(label) : label,
  );
  const tld = labels.at(-1) ?? "";
  const safe = labels.every(
    (label) =>
      label !== null &&
      highlyRestrictive(label) &&
      !LOOSE_MIDDLE_DOT.test(label) &&
      !SLASH_LOOKALIKE.test(label) &&
      !wholeScriptConfusable(label, tld ?? "", ascii.at(-1) ?? ""),
  );
  return safe ? { host: labels.join("."), safe } : { host: asciiHost, safe };
};
