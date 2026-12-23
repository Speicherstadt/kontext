/**
 * Die Reihenfolge der Zeichen im Text eines Links (UAX #9). Geprüft wird er, wie er im Text steht
 * (link-check.ts); hier steht, was den Browser ihn anders zeichnen lassen kann. Statt das
 * nachzubauen, zeichnet die App ihren eigenen Link ohne solche Zeichen (`linkLabel`), und bei einem
 * Link in einer Mail wird nachgefragt (components/link-text.ts). Rein.
 */
import { withoutBidiControls } from "./bidi";
import { FILE_ENDINGS, visible } from "./link-check";
import { isEnding } from "./lookalike";

/** Zeichen für die Schreibrichtung, unter ihren Namen in UAX #9. */
export const BIDI = {
  LRM: "\u200e",
  RLM: "\u200f",
  PDF: "\u202c",
  LRO: "\u202d",
  RLO: "\u202e",
  LRI: "\u2066",
  RLI: "\u2067",
  PDI: "\u2069",
} as const;

/** Die Blöcke, für die DerivedBidiClass.txt R, AL oder AN vorgibt, auch für noch freie Zeichen. */
const RTL =
  "[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff\\u{10800}-\\u{10fff}\\u{1e800}-\\u{1efff}]";

const RTL_CHAR = new RegExp(RTL, "u");
const RTL_CHARS = new RegExp(RTL, "gu");
const RTL_LETTER = new RegExp(`(?=\\p{L})${RTL}`, "u");
const LTR_LETTER = new RegExp(`(?!${RTL})\\p{L}`, "u");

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

/** Zeichen, die über sich hinaus ordnen: RLE, LRO, RLO, RLI und FSI. */
const ORDERS = /[\u202b\u202d\u202e\u2067\u2068]/g;

/** Was zwischen LRO und PDF zählt. Ein Zeichen je Treffer: Wiederholungen brechen bei sehr langem Text ab. */
const SIGNS = new RegExp(`[\\p{Bidi_Control}<]|${RTL}`, "gu");

/** LRO und PDF ohne eines dieser Zeichen dazwischen, etwa um eine Telefonnummer, kehren nichts um. */
const withoutClosedLro = (text: string): string =>
  (text.match(SIGNS) ?? []).join("").replaceAll(BIDI.LRO + BIDI.PDF, "");

/**
 * Die Zeichen aus `ORDERS`, die in einem Text oder in HTML gelten, jedes einmal. Ein RLO zählt auch
 * geschlossen: Ob sein PDF gilt, hinge an den Elementen dazwischen, und in gewöhnlichem Text kommt
 * keins vor.
 */
export const ordersIn = (text: string): string =>
  [...new Set(withoutClosedLro(text).match(ORDERS))].join("");

/** `ordersIn` für das HTML einer Mail, auch für Zeichen, die als `\202e` in ihrem CSS stehen. */
export const ordersInHtml = (html: string): string =>
  ordersIn(
    html.replace(/\\0{0,2}(20[26][\da-e])/gi, (_, code) =>
      String.fromCharCode(Number.parseInt(code, 16)),
    ),
  );

/** Trennzeichen der Klassen B und S: In Text von rechts nach links tauschen die Teile die Plätze (L1). */
const SEPARATORS = "\\t\\v\\x1c-\\x1f\\x85\\u2029";

/** Was ein Text, von dem nichts zu sehen ist, noch bewirkt, als Zeichen, die sich nicht lesen. */
export const orderingOnly = (text: string): string =>
  text.replace(RTL_CHARS, BIDI.RLM).replace(/\P{Bidi_Control}+/gu, BIDI.LRM);

const WORD = `(?!${RTL})[\\p{L}\\p{N}]`;
const FROM_FIRST_TO_LAST_WORD = new RegExp(`${WORD}[\\s\\S]*${WORD}`, "u");

/** Was zwischen den lateinischen Buchstaben und Ziffern steht; um den ganzen Text herum sind Zeichen üblich. */
const inside = (text: string) => FROM_FIRST_TO_LAST_WORD.exec(text)?.[0] ?? "";

/** Ob zwischen lateinischen Buchstaben und Ziffern etwas von rechts nach links steht. */
export const hasRtlInside = (text: string) => RTL_CHAR.test(text) && RTL_CHAR.test(inside(text));

/** Ohne etwas davon läuft alles von links nach rechts, und nichts ordnet um. */
const RUNS_RTL = new RegExp(`[\\u200f\\u202b\\u202e\\u2067\\u2068]|${RTL}`, "u");

/**
 * Was Teile umordnen kann: Zeichen für die Schreibrichtung, Trennzeichen, und was von rechts nach
 * links läuft, ohne Buchstabe zu sein. Arabische und hebräische Buchstaben stehen in vielen Adressen.
 */
const REORDERS = new RegExp(`[\\p{Bidi_Control}${SEPARATORS}]|(?![\\p{L}\\p{M}])${RTL}`, "u");

const SEEN = "(?![\\p{Default_Ignorable_Code_Point}\\u2800\\u{1d159}])[\\p{L}\\p{N}\\p{P}\\p{S}]";

/**
 * Leerraum, der auf beiden Seiten an etwas Sichtbares grenzt, auch an ein Isolat oder eine Einbettung
 * darum: Er bleibt dazwischen. Jeder andere kann an den Rand rücken und trennt dann nichts mehr.
 */
const PARTING_SPACE = new RegExp(
  `${SEEN}[\\u202c\\u2069]*[\\p{Zs}\\n]+[\\u202a\\u202b\\u202d\\u202e\\u2066-\\u2068]*${SEEN}`,
  "u",
);

/** Ein Name mit nur einem Punkt, auch mit einer Marke davor. */
const FILE_NAME = /^([\p{L}\p{N}_-]+)\p{Bidi_Control}?\.(\p{L}+)$/u;

/** „Rechnung-٢٠٢٤.pdf“ bleibt ein Dateiname, „net.php“ kann sich als „php.net“ lesen. */
const isFileName = (text: string): boolean => {
  const [, name = "", ending = ""] = FILE_NAME.exec(text) ?? [];
  return FILE_ENDINGS.has(ending.toLowerCase()) && !isEnding(name);
};

/** Ob etwas die Teile einer Adresse umordnen kann, oder die eines Texts, der danach eine ist. */
const reordersAddress = (text: string): boolean => {
  // Die Tabulatoren einer Einrückung stehen am Anfang ihrer Zeile und trennen nichts.
  const read = text.normalize("NFKC").replace(/\n\s+/g, "\n");
  const inner = inside(read);
  return (
    REORDERS.test(inner) &&
    mayBeAddress(visible(read).replace(/\s/g, "")) &&
    (mayBeAddress(read) || !PARTING_SPACE.test(read)) &&
    !isFileName(inner)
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

const withoutLeading = (text: string): string =>
  /\p{L}/u.test(text) ? text.replace(LEADING, "") : text;

/**
 * Wie sich ein Link liest, und ob er in einer anderen Reihenfolge zu sehen sein kann. In `text`
 * stehen seine Elemente als Zeichen, `around` ist, was um ihn und in ihm vorgegeben ist.
 */
export const readInOrder = (text: string, around: string) => {
  const orders = around + ordersIn(text);
  const reverses =
    (orders.includes(BIDI.RLO) && LTR_LETTER.test(visible(text))) ||
    (orders.includes(BIDI.LRO) && hasRtlLetter(text));
  return {
    readings: [...new Set([text, RUNS_RTL.test(orders) ? withoutLeading(text) : text])],
    mayDiffer: reverses || (RUNS_RTL.test(orders + text) && reordersAddress(text)),
  };
};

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
