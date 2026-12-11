/**
 * Mails für Email/import zu Stapeln sammeln: höchstens 25 Mails und 6 MB je Anfrage, eine
 * größere Mail allein (sie geht über den Upload, siehe importer.ts). Reine Funktionen.
 */
import { INLINE_LIMIT, type MailToImport } from "./importer";

const BATCH = 25;

const bytesOf = (batch: readonly MailToImport[]): number =>
  batch.reduce((sum, mail) => sum + mail.raw.length, 0);

/**
 * Nimmt `mail` zu den wartenden Mails: was davon jetzt in dieser Reihenfolge gesendet wird
 * (auch ein leerer Stapel, den der Aufrufer überspringt) und was weiter wartet. Eine Mail über
 * dem Limit wird sofort gesendet, damit sie nicht im Speicher liegt, während die nächste kommt.
 */
export const addToBatch = (
  waiting: readonly MailToImport[],
  mail: MailToImport,
): { send: MailToImport[][]; waiting: MailToImport[] } => {
  const full = waiting.length >= BATCH || bytesOf(waiting) + mail.raw.length > INLINE_LIMIT;
  const batch = full ? [mail] : [...waiting, mail];
  const large = mail.raw.length > INLINE_LIMIT;
  return {
    send: [...(full ? [[...waiting]] : []), ...(large ? [batch] : [])],
    waiting: large ? [] : batch,
  };
};
