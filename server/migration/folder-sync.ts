/**
 * Taking over one IMAP folder into a Stalwart folder: the UIDs above the last run in pages, mails
 * Stalwart already has (same Message-ID) only get the folder, new ones are imported. Shared by the
 * move from Gmail & Co. (sync-runner.ts) and external accounts (server/external/fetcher.ts).
 */

import { foldInTurn } from "../in-turn";
import { addBySize } from "./batch";
import { imapCategories } from "./categories";
import { keywordsOf } from "./imap-folders";
import { type ImapSource, MAX_MAIL_BYTES, type MailHead } from "./imap-source";
import type { Importer, MailToImport } from "./importer";
import type { FolderState, SyncCounts } from "./syncs";

const HEADS_PAGE = 200;

const addHead = addBySize<MailHead>((head) => head.size);

/**
 * Die Mails einer Seite in Stapeln zu höchstens 25 Mails oder 6 MB, nach der Größe, die der
 * Server nennt (die Regel steht in batch.ts). Die Stapel sammeln sich in einer lokalen Liste,
 * statt je Mail kopiert zu werden.
 */
export const batchesOf = (heads: MailHead[]): MailHead[][] => {
  const batches: MailHead[][] = [];
  const left = heads.reduce<MailHead[]>((waiting, head) => {
    const next = addHead(waiting, head);
    batches.push(...next.send.filter((batch) => batch.length > 0));
    return next.waiting;
  }, []);
  return left.length > 0 ? [...batches, left] : batches;
};

export type FolderSync = {
  importer: Importer;
  source: ImapSource;
  accountId: string;
  path: string;
  mailboxId: string;
  /** Message-ID → email id of what the account already has; grows with every import. */
  known: Map<string, string>;
  counts: SyncCounts;
  previous: FolderState | undefined;
  /** Called after every page with the folder's new state, so a broken run resumes there. */
  save: (state: FolderState) => Promise<void>;
  /** Extra keywords for every imported mail (e.g. none of the old flags: the mail is new). */
  keywordsFor?: (head: MailHead) => Record<string, true>;
};

/** Was seit dem letzten Lauf im Ordner neu ist. */
const listNew = async (source: ImapSource, path: string, previous: FolderState | undefined) => {
  const listed = await source.newUids(path, previous?.lastUid ?? 0);
  // A new UIDVALIDITY means the folder was rebuilt: start over (duplicates are skipped).
  return previous && listed.uidValidity !== previous.uidValidity ? source.newUids(path, 0) : listed;
};

type Taking = Required<Omit<FolderSync, "previous" | "save">>;

/** Importiert einen Stapel Mails, die das Konto noch nicht hat. */
const importBatch = async (
  { importer, source, accountId, path, mailboxId, known, counts, keywordsFor }: Taking,
  batch: MailHead[],
) => {
  const raw = await source.sources(
    path,
    batch.map((head) => head.uid),
  );
  const taken = batch.flatMap((head) => {
    const data = raw.get(head.uid);
    const mail: MailToImport | null = data
      ? {
          raw: data,
          mailboxId,
          keywords: keywordsFor(head),
          categories: imapCategories(head.flags),
          receivedAt: head.internalDate?.toISOString().replace(/\.\d{3}Z$/, "Z") ?? null,
        }
      : null;
    return mail ? [{ head, mail }] : [];
  });
  const outcome = await importer.importMails(
    accountId,
    taken.map(({ mail }) => mail),
  );
  counts.imported += outcome.imported;
  counts.failed += batch.length - outcome.imported;
  // The ids follow the mails sent, not the batch: one that did not come leaves a gap there.
  taken.forEach(({ head }, i) => {
    const id = outcome.ids[i];
    if (head.messageId && id) known.set(head.messageId, id);
  });
};

/** Eine Seite Kopfdaten: bekannte Mails bekommen nur den Ordner, neue werden importiert. */
const takePage = async (taking: Taking, heads: MailHead[]) => {
  const { importer, accountId, mailboxId, known, counts } = taking;
  const fresh = heads.filter((head) => !head.messageId || !known.has(head.messageId));
  const again = heads.filter((head) => head.messageId && known.get(head.messageId));
  await importer.addToFolders(
    accountId,
    Object.fromEntries(again.map((head) => [known.get(head.messageId!)!, mailboxId])),
  );
  counts.added += again.length;
  // Larger than the limit by the server's own word: not even fetched.
  const fitting = fresh.filter((head) => head.size <= MAX_MAIL_BYTES);
  counts.failed += fresh.length - fitting.length;
  for (const batch of batchesOf(fitting)) await importBatch(taking, batch);
};

/** Syncs one folder; returns its state after the run. */
export const syncFolder = async ({
  previous,
  save,
  keywordsFor = (head) => keywordsOf(head.flags),
  ...rest
}: FolderSync): Promise<FolderState> => {
  const { source, path } = rest;
  const listed = await listNew(source, path, previous);
  const after = previous?.uidValidity === listed.uidValidity ? (previous.lastUid ?? 0) : 0;
  // Nur die Anfänge der Seiten stehen bereit; ihre UIDs schneidet erst der Schritt heraus.
  const starts = Array.from(
    { length: Math.ceil(listed.uids.length / HEADS_PAGE) },
    (_, page) => page * HEADS_PAGE,
  );
  return foldInTurn<number, FolderState>(
    starts,
    { uidValidity: listed.uidValidity, lastUid: after },
    async (_state, start) => {
      const heads = await source.heads(path, listed.uids.slice(start, start + HEADS_PAGE));
      await takePage({ ...rest, keywordsFor }, heads);
      const state = { uidValidity: listed.uidValidity, lastUid: heads.at(-1)?.uid ?? after };
      await save(state);
      return state;
    },
  );
};
