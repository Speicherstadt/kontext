/**
 * Eine Mail an ihrer Kennung wiedererkennen, auch nachdem Stalwart ihre Unterhaltung mit einer
 * anderen zusammengelegt hat. In Stalwart 1.3.2 ist die Kennung eine Zahl aus 64 Bit: oben die
 * Unterhaltung, unten die Mail (`from_parts`, crates/types/src/id.rs). Beim Zusammenlegen ändert sich
 * nur die obere Hälfte (crates/services/src/task_manager/tasks/merge_threads.rs); die untere zählt je
 * Konto hoch und wird nicht neu vergeben (`reserve_document_id`, crates/store/src/write/batch.rs).
 */

/** Stalwarts Ziffern zur Basis 32 (encodify 1.0.3, src/base32/alphabet.rs). */
const DIGITS = "abcdefghijklmnopqrstuvwxyz792013";

/**
 * Wie Stalwart eine Zahl bis 64 Bit schreibt: ohne führende Null („a“), höchstens 13 Ziffern, und bei
 * 13 ist die erste kleiner als 16 (13 · 5 Bit sind eins mehr als 64).
 */
const STALWART_ID = /^(?:a|[b-z012379][a-z012379]{0,11}|[b-p][a-z012379]{12})$/;

/** Ob die Kennung von Stalwart stammen kann; andere lassen sich nur als Ganzes vergleichen. */
export const isStalwartId = (emailId: string): boolean => STALWART_ID.test(emailId);

/**
 * Der Teil der Kennung, der bleibt; bei Kennungen anderer Server die ganze. Nur innerhalb eines
 * Kontos eindeutig (`mailKey`).
 */
export const lastingId = (emailId: string): string => {
  if (!isStalwartId(emailId)) return emailId;
  // 32 Bit sind sechs Ziffern und die unteren zwei Bit der siebten.
  const [seventh, rest] = [emailId.slice(-7, -6), emailId.slice(-6)];
  const low = seventh && DIGITS[DIGITS.indexOf(seventh) % 4];
  return `${low}${rest}`.replace(/^a+(?=.)/, "");
};

/** Schlüssel einer Mail über alle Konten hinweg. */
export const mailKey = (accountId: string, emailId: string): string =>
  `${accountId}/${lastingId(emailId)}`;
