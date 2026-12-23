/**
 * Die Reihenfolge der Zeichen im Text eines Links (UAX #9). Geprüft wird er, wie er im Text steht
 * (link-check.ts); hier steht, was den Browser ihn anders zeichnen lassen kann. Statt das
 * nachzubauen, zeichnet die App ihren eigenen Link ohne solche Zeichen (`linkLabel`), und bei einem
 * Link in einer Mail wird nachgefragt (components/link-text.ts). Rein.
 */
import { withoutBidiControls } from "./bidi";
import { FILE_ENDINGS, visible } from "./link-check";

/** Die Blöcke, für die DerivedBidiClass.txt R, AL oder AN vorgibt, auch für noch freie Zeichen. */
const RTL =
  "[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff\\u{10800}-\\u{10fff}\\u{1e800}-\\u{1efff}]";

const RTL_CHARS = new RegExp(RTL, "gu");
const RTL_LETTER = new RegExp(`(?=\\p{L})${RTL}`, "u");
const LTR_LETTER = new RegExp(`(?!${RTL})\\p{L}`, "u");
const LTR_WORD = `(?!${RTL})[\\p{L}\\p{N}]`;

/** Ob lateinische Buchstaben oder Ziffern darin stehen, oder die einer anderen Schrift von links nach rechts. */
export const hasLtrWord = (text: string) => new RegExp(LTR_WORD, "u").test(text);

const hasRtlLetter = (text: string) => RTL_LETTER.test(text);

/** Der Text, wie er sich liest, ohne arabische, hebräische und verwandte Zeichen. */
const latin = (text: string) => visible(text).replace(RTL_CHARS, "").trim();

/** „Rechnung“ auf Hebräisch mit „.pdf“: Außer der Endung steht nichts da, das eine Adresse wäre. */
const isBareEnding = (text: string) =>
  FILE_ENDINGS.has(text.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase());

/**
 * Ob diese Zeichen, wie auch immer geordnet, eine Adresse zeigen können: Sie hat einen Punkt und
 * eine Endung aus zwei Buchstaben, mit Leerraum gilt sie nur, wenn sie mit „https://“ beginnt.
 */
export const mayBeAddress = (text: string): boolean => {
  const read = latin(text);
  if (!read.includes(".") || !/\p{L}[\s\S]*\p{L}/u.test(read) || isBareEnding(read)) return false;
  return !/\s/.test(read) || (read.includes(":") && /\/[\s\S]*\//.test(read));
};

/**
 * Leerraum am Rand einer Einbettung oder eines Isolats: Von dort kann er an den Rand des ganzen
 * Texts rücken und trennt dann nichts mehr.
 */
export const EDGE_SPACE = /[\u202a-\u202e\u2066-\u2068]\s|\s[\u202c\u2069]/;

/** Was der Text um einen Link, seine Zeichen oder die Elemente um ihn für die Reihenfolge vorgeben. */
export type Order = {
  /** Es kann von rechts nach links laufen. */
  rtl: boolean;
  /** Lateinische Buchstaben kehren sich um (RLO, `bidi-override` mit `rtl`). */
  reversesLtr: boolean;
  /** Arabische und hebräische Buchstaben kehren sich um (LRO, `bidi-override` mit `ltr`). */
  reversesRtl: boolean;
};

export const PLAIN: Order = { rtl: false, reversesLtr: false, reversesRtl: false };

export const joinOrders = (a: Order, b: Order): Order => ({
  rtl: a.rtl || b.rtl,
  reversesLtr: a.reversesLtr || b.reversesLtr,
  reversesRtl: a.reversesRtl || b.reversesRtl,
});

/** Zeichen, die über sich hinaus ordnen: RLE, LRO, RLO, RLI und FSI. */
export const ORDERS = /[\u202b\u202d\u202e\u2067\u2068]/;

/** LRO und PDF ohne arabische oder hebräische Buchstaben dazwischen, etwa um eine Telefonnummer, kehren nichts um. */
const CLOSED_LRO = new RegExp(`\\u202d(?:(?!${RTL})\\P{Bidi_Control})*\\u202c`, "gu");

/**
 * Was die Zeichen eines Textknotens vorgeben. Ein RLO zählt auch geschlossen: Ob sein PDF gilt,
 * hinge an den Elementen dazwischen, und in gewöhnlichem Text kommt keins vor.
 */
export const orderIn = (text: string): Order => ({
  rtl: /[\u202b\u202e\u2067\u2068]/.test(text),
  reversesLtr: text.includes("\u202e"),
  reversesRtl: text.replace(CLOSED_LRO, "").includes("\u202d"),
});

/** Ob ein Element unter dieser Vorgabe Buchstaben hat, die sich umkehren. */
export const isReversed = (
  element: { textContent: string | null },
  { reversesLtr, reversesRtl }: Order,
): boolean =>
  (reversesLtr && LTR_LETTER.test(visible(element.textContent ?? ""))) ||
  (reversesRtl && hasRtlLetter(element.textContent ?? ""));

/** Zeichen für die Schreibrichtung, und was von rechts nach links läuft, ohne Buchstabe zu sein. */
const REORDERS = new RegExp(`\\p{Bidi_Control}|(?![\\p{L}\\p{M}])${RTL}`, "u");

const RTL_CHAR = new RegExp(RTL, "u");

/** Trennzeichen der Klassen B und S: In Text von rechts nach links tauschen die Teile die Plätze (L1). */
// biome-ignore lint/suspicious/noControlCharactersInRegex: Gesucht werden gerade diese Steuerzeichen.
const SEPARATES = /[\t\u000b\u001c-\u001f\u0085\u2029]/;

const FROM_FIRST_TO_LAST_WORD = new RegExp(`${LTR_WORD}[\\s\\S]*${LTR_WORD}`, "u");

/** „Rechnung.pdf“ mit einer Marke nur vor der Endung: Aus einem Dateinamen wird so keine Adresse. */
const MARKED_ENDING = /^[^.。:/\s\p{Bidi_Control}]+\p{Bidi_Control}\.(\p{L}+)$/u;

/**
 * Ob zwischen den lateinischen Buchstaben und Ziffern des Texts etwas steht, das sie umordnen kann;
 * um den ganzen Text herum ist es üblich. Arabische und hebräische Buchstaben stehen in vielen
 * Adressen und zählen nur mit `letters`, Trennzeichen nur in Text von rechts nach links.
 */
export const reordersInside = (
  text: string,
  { letters, rtl }: { letters: boolean; rtl: boolean },
): boolean => {
  const inner = FROM_FIRST_TO_LAST_WORD.exec(text.normalize("NFKC"))?.[0] ?? "";
  if (FILE_ENDINGS.has(MARKED_ENDING.exec(inner)?.[1]?.toLowerCase() ?? "")) return false;
  return (
    REORDERS.test(inner) || (letters && RTL_CHAR.test(inner)) || (rtl && SEPARATES.test(inner))
  );
};

/**
 * Satzzeichen und Ziffern vor dem ersten Wort: In Text von rechts nach links stehen sie rechts von
 * ihm (UAX #9, N1 und N2), „/portal.example“ liest sich dort „portal.example/“. Ziffern direkt vor
 * einem Buchstaben gehören zu ihm.
 */
const LEADING = new RegExp(
  `^(?:[^\\p{L}]*(?:[^\\p{L}\\p{N}]|(?!\\p{L})${RTL})(?=\\p{L})|[^\\p{L}\\p{N}]+)`,
  "u",
);

export const withoutLeading = (text: string): string => text.replace(LEADING, "");

/** RLO, und jedes LRO außer um Ziffern und Satzzeichen allein (bis zum PDF, BD11). */
const OVERRIDES = /\u202e|\u202d(?![^\p{L}\p{Bidi_Control}]*\u202c)/gu;

/** Formatzeichen der Klassen R, AL und AN, von denen nichts zu sehen ist, etwa U+070F und U+0600. */
const UNSEEN_RTL = new RegExp(`(?=\\p{Cf})${RTL}`, "gu");

/**
 * Der Text eines Links, den die App selbst zeichnet, ohne die Zeichen, die ihn umordnen, und ob er
 * eine Adresse ist, die von links nach rechts zu zeichnen ist. Ein Satz mit arabischen oder
 * hebräischen Buchstaben behält seine Zeichen außer `OVERRIDES`.
 */
export const linkLabel = (text: string): { label: string; address: boolean } => {
  const rtl = hasRtlLetter(text);
  if (mayBeAddress(text) && !(rtl && /\s/.test(visible(text))))
    return { label: withoutBidiControls(text).replace(UNSEEN_RTL, ""), address: true };
  return { label: rtl ? text.replace(OVERRIDES, "") : withoutBidiControls(text), address: false };
};
