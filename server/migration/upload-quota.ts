/** Stalwarts Upload-Grenze: was ein Lauf dann sagt, und ein Stopp für Läufe, die nicht weitermachen. */
import type { MailOutcome } from "./importer";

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
 * Hält den Lauf an, wenn Stalwarts Upload-Grenze erreicht ist (für Läufe, die nicht mittendrin
 * weitermachen). Vorher zählen, was der Stapel gebracht hat: Es ist schon im Konto.
 */
export const stopAtQuota = ({ deferred }: Pick<MailOutcome, "deferred">, notice: string): void => {
  if (deferred.length) throw new Error(notice);
};
