/**
 * Zeichen für die Schreibrichtung im Text eines Links (UAX #9). Wie bei Namen (bidi.ts) bekommt der
 * Browser sie dort nicht, wo sie eine Adresse umordnen: So steht sie da, wie sie geprüft wird. Rein.
 */
import { withoutBidiControls } from "./bidi";
import { visible } from "./link-check";

/**
 * Buchstaben von rechts nach links: die Blöcke, für die DerivedBidiClass.txt R oder AL vorgibt. Nur
 * mit ihnen brauchen Zeichen für die Schreibrichtung einen Platz mitten im Text.
 */
const RTL_LETTER =
  /(?=\p{L})[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

const hasRtlLetter = (text: string) => RTL_LETTER.test(text);

/**
 * RLO, und LRO außer um Ziffern und Satzzeichen allein (bis zum PDF, BD11): So bringt eine
 * Telefonnummer aus dem Adressbuch sie mit, und in arabischem oder hebräischem Text stünden ihre
 * Teile sonst von rechts nach links.
 */
const OVERRIDES = /\u202e|\u202d(?![^\p{L}\p{Bidi_Control}]*\u202c)/gu;

/**
 * Der Text eines Links, den die App selbst zeichnet, ohne die Zeichen, die ihn umordnen. Neben
 * arabischen oder hebräischen Buchstaben bleiben alle außer `OVERRIDES`.
 */
export const linkLabel = (text: string): string =>
  hasRtlLetter(text) ? text.replace(OVERRIDES, "") : withoutBidiControls(text);

/** Ein Zeichen für die Schreibrichtung zwischen sichtbaren, nicht nur um den Text herum. */
const INNER_CONTROL = /[^\p{Bidi_Control}\s]\s*\p{Bidi_Control}[\s\S]*[^\p{Bidi_Control}\s]/u;

/**
 * Gelesen wie in der Prüfung (link-check.ts). Eine Adresse hat Punkt oder Doppelpunkt; mit Leerraum
 * gilt sie nur, wenn sie mit „https://“ beginnt.
 */
const mayBeAddress = (text: string) => {
  const read = visible(text);
  if (!/\p{L}/u.test(read)) return false;
  return /\s/.test(read) ? /:/.test(read) && /\/[\s\S]*\//.test(read) : /[.:]/.test(read);
};

/** Ob der Text eine Adresse sein kann, in der nichts von rechts nach links steht: Umordnen darf sie nichts. */
export const isLtrAddress = (text: string): boolean => !hasRtlLetter(text) && mayBeAddress(text);

/**
 * Welche Zeichen aus dem Text eines Links in einer Mail gehen, damit er so zu sehen ist, wie er
 * geprüft wird (UAX #9; „treating X in isolation“, UTS #39, Abschnitt 4); null für keine. Ein RLO
 * geht immer, ein LRO nur neben Buchstaben, die es umdreht: Um eine Telefonnummer ist es üblich.
 * Alle gehen, wenn sie mitten in dem stehen, was eine Adresse sein kann. Um den ganzen Text herum
 * und in arabischem oder hebräischem Text bleiben sie, dort ordnen sie die Satzzeichen.
 */
export const reorderingControls = (text: string): RegExp | null => {
  if (hasRtlLetter(text)) return text.search(OVERRIDES) < 0 ? null : OVERRIDES;
  if (INNER_CONTROL.test(text) && isLtrAddress(text)) return /\p{Bidi_Control}/gu;
  return text.includes("\u202e") ? /\u202e/gu : null;
};
