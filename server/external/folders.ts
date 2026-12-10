/**
 * Which folders of an external account are fetched and where each lands. Without "all folders"
 * only the inbox, as before; with it every real folder (no views, spam or trash, as in a move:
 * server/migration/imap-folders.ts; no drafts either, see externalTarget). Into the person's own folders the provider's special folders
 * keep their role (sent to sent); into the account's own folder everything lands below it under
 * its name at the provider ("Gesendet", "Kunden/Hoffmann"). Pure functions.
 */
import type { TargetFolder } from "../migration/folders";
import { folderPath, type ImapFolder, imapTarget } from "../migration/imap-folders";
import type { FolderState } from "../migration/syncs";
import type { ExternalTarget } from "./store";

export const INBOX = "INBOX";
const INBOX_FOLDER: ImapFolder = { path: INBOX, delimiter: "/", flags: [] };

/** Where one folder of the provider lands, or null when it is not fetched. */
export const externalTarget = (folder: ImapFolder, into: ExternalTarget): TargetFolder | null => {
  const target = imapTarget(folder);
  // Drafts are work in progress, and one carries the Message-ID of the mail later sent from it:
  // fetched, it would be taken for that mail, and deleting it would take the sent mail along.
  if (target?.role === "drafts") return null;
  if (!target || into === "inbox") return target;
  if (target.role === "inbox") return { role: null, path: [] };
  return { role: null, path: target.role ? folderPath(folder) : target.path };
};

export type FetchedFolder = { path: string; target: TargetFolder };

const isInbox = (path: string) => path.toUpperCase() === INBOX;

/**
 * The folders of one run, the inbox first (a mail in the inbox and under a label lands there);
 * by path, as below the account's own folder the inbox has no role.
 */
export const fetchedFolders = (
  listed: ImapFolder[],
  allFolders: boolean,
  into: ExternalTarget,
): FetchedFolder[] =>
  (allFolders ? listed : [INBOX_FOLDER])
    .flatMap((folder) => {
      const target = externalTarget(folder, into);
      return target ? [{ path: folder.path, target }] : [];
    })
    .sort((a, b) => Number(isInbox(b.path)) - Number(isInbox(a.path)));

export type FolderStates = Record<string, FolderState>;

/**
 * The stored state: per folder path. Accounts from before "all folders" kept only the inbox's
 * state ({ uidValidity, lastUid }); it becomes the state of INBOX.
 */
export const statesOf = (stored: unknown): FolderStates => {
  // Without a prototype: a folder at the provider may be called "__proto__" too.
  const states: FolderStates = Object.create(null);
  if (!stored || typeof stored !== "object") return states;
  // The old shape has plain values; a folder may be called "lastUid", but its state is an object.
  const { uidValidity, lastUid } = stored as Record<string, unknown>;
  if (typeof uidValidity === "string" || typeof lastUid === "number")
    return Object.assign(states, { [INBOX]: stored as FolderState });
  return Object.assign(states, stored as FolderStates);
};

/** The earliest of the runs' look-backs; null (the whole account) when one of them needs it. */
export const earliest = (dates: (Date | null)[]): Date | null =>
  !dates.length || dates.some((date) => date === null)
    ? null
    : new Date(Math.min(...(dates as Date[]).map((date) => date.getTime())));
