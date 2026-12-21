/**
 * Bidi-Steuerzeichen in Anzeigenamen aus Mails. Den Namen wählt der Absender: Mit einem RLO
 * (U+202E) zeichnet der Browser „‹RLO›rebew sanoj“ als „jonas weber“. Statt nachzubauen, wie er
 * Einbettungen, Isolate und Klammern dabei ordnet (UAX #9), bekommt er die Steuerzeichen gar
 * nicht: Gezeigt und verglichen wird der Name, wie er im Text steht. Rein.
 */

/**
 * LRE, RLE, PDF, LRO, RLO (U+202A–U+202E), LRI, RLI, FSI, PDI (U+2066–U+2069), LRM, RLM (U+200E,
 * U+200F) und ALM (U+061C): die Zeichen mit Bidi_Control in PropList.txt.
 */
const BIDI_CONTROLS = /[‪-‮⁦-⁩‎‏؜]/gu;

/** Der Text ohne Bidi-Steuerzeichen; Buchstaben rechts-nach-links laufender Schriften bleiben. */
export const withoutBidiControls = (text: string): string => text.replace(BIDI_CONTROLS, "");
