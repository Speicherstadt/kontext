/** Stalwarts Upload-Grenze: was ein Lauf dann sagt, und ein Stopp für Läufe, die nicht weitermachen. */
import type { Importer, MailOutcome, MailToImport } from "./importer";

/**
 * Stalwart zählt Uploads je Konto in festen Zeitfenstern von `uploadTtl` (Standard eine Stunde) und
 * nimmt je Fenster 1000 Dateien oder 50 MB an (`maxUploadCount`, `uploadQuota`; Standardwerte in
 * crates/registry/src/schema/structs_impl.rs, Zählung in crates/common/src/storage/blob.rs,
 * abgelehnt in crates/jmap/src/blob/upload.rs). Auch abgelehnte Uploads zählen mit; Platz gibt es
 * erst im nächsten Fenster, also spätestens nach einer Stunde.
 */
export const uploadQuotaNotice = (next: string): string =>
  "Stalwarts Grenze für Uploads ist für den Moment erreicht. Platz wird spätestens nach einer " +
  `Stunde wieder frei. ${next}`;

/**
 * Importiert einen Stapel und hält den Lauf an, wenn Stalwarts Upload-Grenze erreicht ist (für
 * Läufe, die nicht mittendrin weitermachen). `count` zählt vorher, was der Stapel gebracht hat:
 * Was Stalwart schon importiert hat, zählt auch bei einem Stopp.
 */
export const importOrStop = async (
  importer: Pick<Importer, "importMails">,
  accountId: string,
  mails: MailToImport[],
  notice: string,
  count: (outcome: MailOutcome) => void,
): Promise<void> => {
  const outcome = await importer.importMails(accountId, mails);
  count(outcome);
  if (outcome.deferred.length) throw new Error(notice);
};
