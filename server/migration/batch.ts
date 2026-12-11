/**
 * Mails für Email/import zu Stapeln sammeln: höchstens 25 Mails und 6 MB je Anfrage, eine
 * größere Mail allein (sie geht über den Upload, siehe importer.ts). Reine Funktionen. Die Regel
 * steht einmal, für geladene Mails (ihre Bytes) wie für Kopfdaten (die Größe, die der Server nennt).
 */
import { INLINE_LIMIT, type MailToImport } from "./importer";

const BATCH = 25;

/**
 * Nimmt `item` zu den wartenden: was davon jetzt in dieser Reihenfolge gesendet wird (auch ein
 * leerer Stapel, den der Aufrufer überspringt) und was weiter wartet. Was über dem Limit liegt,
 * wird sofort gesendet, damit es nicht im Speicher liegt, während das nächste kommt.
 */
export const addBySize =
  <T>(sizeOf: (item: T) => number) =>
  (waiting: readonly T[], item: T): { send: T[][]; waiting: T[] } => {
    const size = sizeOf(item);
    const held = waiting.reduce((sum, other) => sum + sizeOf(other), 0);
    const full = waiting.length >= BATCH || held + size > INLINE_LIMIT;
    const batch = full ? [item] : [...waiting, item];
    const large = size > INLINE_LIMIT;
    return {
      send: [...(full ? [[...waiting]] : []), ...(large ? [batch] : [])],
      waiting: large ? [] : batch,
    };
  };

/** Die Stapel-Regel für geladene Mails: es zählen die Bytes der Mail. */
export const addToBatch = addBySize<MailToImport>((mail) => mail.raw.length);
