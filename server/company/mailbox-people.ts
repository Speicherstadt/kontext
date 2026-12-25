/** Welche gemeinsamen Postfächer eine Änderung an einer Person berührt. */
import { type CompanyDeps, type Loaded, withFollowUp } from "./context";

/** The shared mailboxes a person works in, as member or reader. */
export const mailboxesOf = (loaded: Loaded, userId: string) =>
  loaded.company.mailboxes
    .filter((mailbox) => mailbox.memberIds.includes(userId) || mailbox.readerIds.includes(userId))
    .map((mailbox) => mailbox.id);

/** The mailboxes whose people a change of membership touches: those joined or left. */
export const membershipChanged = (loaded: Loaded, userId: string, wanted: string[]) =>
  loaded.company.mailboxes
    .filter((mailbox) => mailbox.memberIds.includes(userId) !== wanted.includes(mailbox.id))
    .map((mailbox) => mailbox.id);

/**
 * Führt eine Änderung an den Personen dieser Postfächer aus und meldet sie danach: Wer in einem
 * Postfach arbeitet, öffnet dessen Ordner in Dokumente (documents/mailboxes.ts).
 */
export const createChanging =
  (mailboxChanged: CompanyDeps["mailboxChanged"]) =>
  <T>(mailboxIds: string[], write: () => Promise<T>) =>
    withFollowUp(write, (answered) => {
      for (const id of new Set(mailboxIds)) mailboxChanged?.(id, answered);
    });
