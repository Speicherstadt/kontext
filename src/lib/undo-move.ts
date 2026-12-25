/**
 * The way back from a move (archive, trash, spam, another folder): the mails go from where they
 * went back to where they were, and each keyword the move set or removed is turned the other way
 * ($junk set → removed, $notjunk removed → set, as "Kein Spam" does).
 */
export type MailMove = {
  accountId: string;
  ids: string[];
  from: string;
  to: string;
  keywords?: Record<string, true | null>;
  /** Aus „Geplant“ gelöscht: Der Versand ist gestoppt, zurück geht es nur als Entwurf. */
  unsent?: boolean;
};

export const reverseMove = (move: MailMove): MailMove => ({
  ...move,
  from: move.to,
  to: move.from,
  keywords: move.keywords
    ? Object.fromEntries(Object.entries(move.keywords).map(([key, on]) => [key, on ? null : true]))
    : undefined,
});

/**
 * The move narrowed to the mails that still lie where it put them: one moved on or deleted since
 * (a second notice, Wiedervorlage) stays where it is, instead of turning up in two folders.
 */
export const stillMoved = (
  move: MailMove,
  current: { id: string; mailboxIds: Record<string, boolean> }[],
): MailMove => ({
  ...move,
  ids: current.filter((mail) => mail.mailboxIds[move.to]).map((mail) => mail.id),
});
