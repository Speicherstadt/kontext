/**
 * Wer in einem gemeinsamen Postfach gerade welche Mail offen hat oder beantwortet: was App und
 * Server (server/live/mail-readers.ts) darüber austauschen.
 */

/** Wie oft die App eine laufende Meldung auffrischt. */
export const BEAT_MS = 45_000;
/** Zwei ausgelassene Meldungen, dann ist sie weg: Browser takten Hintergrund-Tabs auf eine Minute. */
export const TTL_MS = 100_000;

export type ReadingState = "open" | "reply";
export type MailReader = {
  emailId: string;
  threadId: string;
  memberId: string;
  state: ReadingState;
};
/** `seq` zählt je Postfach hoch: Ereignisse können einander überholen, weil jedes erst geprüft wird. */
export type MailReaders = { seq: number; readers: MailReader[] };

/** Was ein Fenster zeigt. */
export type Reading = Omit<MailReader, "memberId"> & { accountId: string };
