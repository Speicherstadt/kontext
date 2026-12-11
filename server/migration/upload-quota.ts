/** Stalwart's upload quota: what a run says when it reaches it, and a stop for runs that do not resume. */
import type { Importer, MailOutcome, MailToImport } from "./importer";

/**
 * Stalwart keeps uploaded blobs for a while and allows each account only so many of them at once
 * (1000 files or 50 MB by default, then `overQuota`; crates/jmap/src/blob/upload.rs). A big
 * first run reaches it after some batches; the space comes back as the blobs expire.
 */
export const uploadQuotaNotice = (next: string): string =>
  "Stalwarts Grenze für Uploads ist für den Moment erreicht. Platz wird frei, sobald die " +
  `hochgeladenen Mails bei Stalwart verfallen, in der Regel nach einer Stunde. ${next}`;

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
