/**
 * "Nur lesen" for shared mailboxes and handing over a mailbox: folders shared per person with
 * `shareWith` (RFC 8621 §2 with draft-ietf-jmap-sharing rights). Pure functions.
 */

export type MailboxRights = Partial<Record<string, boolean>>;
export type Folder = {
  id: string;
  role: string | null;
  shareWith: Record<string, MailboxRights> | null;
};

/** Read and mark as read; no moving, deleting or sending (Stalwart adds `maySetKeywords`). */
export const READ_ONLY: MailboxRights = { mayReadItems: true, maySetSeen: true };

/** Everything but sharing on: for taking over a former colleague's mailbox. */
export const FULL_ACCESS: MailboxRights = {
  mayReadItems: true,
  mayAddItems: true,
  mayRemoveItems: true,
  maySetSeen: true,
  maySetKeywords: true,
  // Sonst verlöre eine Mail beim Verschieben hierher Notizen und Zuweisung (src/lib/move-loss.ts).
  maySetMetadata: true,
  mayCreateChild: true,
  mayRename: true,
  mayDelete: true,
  maySubmit: true,
};

/** Who can read the account's inbox through `shareWith`. */
export const readersOf = (folders: Folder[]): string[] => {
  const inbox = folders.find((folder) => folder.role === "inbox");
  return Object.entries(inbox?.shareWith ?? {})
    .filter(([, rights]) => rights.mayReadItems)
    .map(([id]) => id);
};

/** Die Freigabe eines Ordners für diese Person, als Eintrag seines Patches. */
const shareEntry = <T>(person: string, value: T): [string, T] => [`shareWith/${person}`, value];

const grants = (given: MailboxRights | undefined, rights: MailboxRights): boolean =>
  Object.keys(rights).every((right) => !rights[right] || given?.[right]);

/**
 * Patches so that exactly `wanted` have at least `rights` in every folder: new people are added,
 * whoever has less gets the rest and keeps what they had, people no longer wanted are removed.
 */
export const sharePatches = (
  folders: Folder[],
  wanted: string[],
  rights: MailboxRights,
  previous: string[] = readersOf(folders),
): Record<string, Record<string, MailboxRights | null>> =>
  Object.fromEntries(
    folders.flatMap(({ id, shareWith }) => {
      const added = wanted.filter((person) => !grants(shareWith?.[person], rights));
      const removed = previous.filter((person) => !wanted.includes(person) && shareWith?.[person]);
      if (!added.length && !removed.length) return [];
      const patch = Object.fromEntries<MailboxRights | null>([
        ...added.map((person) => shareEntry(person, { ...shareWith?.[person], ...rights })),
        ...removed.map((person) => shareEntry(person, null)),
      ]);
      return [[id, patch]];
    }),
  );
