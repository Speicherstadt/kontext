/**
 * Taking over one IMAP folder into a Stalwart folder: the UIDs above the last run in pages, mails
 * Stalwart already has (same Message-ID) only get the folder, new ones are imported. Shared by the
 * move from Gmail & Co. (sync-runner.ts) and external accounts (server/external/fetcher.ts).
 */
import { imapCategories } from "./categories";
import { keywordsOf } from "./imap-folders";
import { type ImapSource, MAX_MAIL_BYTES, type MailHead } from "./imap-source";
import { draftKey, type Importer, INLINE_LIMIT, type MailToImport } from "./importer";
import type { FolderState, SyncCounts } from "./syncs";

const HEADS_PAGE = 200;
const BATCH = 25;

/** Mails of one page split into batches of at most 25 mails or 6 MB. */
export const batchesOf = (heads: MailHead[]): MailHead[][] => {
  const batches: MailHead[][] = [];
  let current: MailHead[] = [];
  let bytes = 0;
  for (const head of heads) {
    if (current.length && (current.length >= BATCH || bytes + head.size > INLINE_LIMIT)) {
      batches.push(current);
      current = [];
      bytes = 0;
    }
    current.push(head);
    bytes += head.size;
  }
  if (current.length) batches.push(current);
  return batches;
};

/** Der Schlüssel einer Mail in `known`: ihre Message-ID. */
const byMessageId = (head: MailHead): string | null => head.messageId;

/**
 * Entwürfe getrennt (zu `knownMessageIds` mit `draftsApart`): Eine gesendete Mail gilt nicht als
 * der Entwurf, aus dem sie stammt, ein Entwurf aber als derselbe Entwurf.
 */
export const draftAwareKey = (head: MailHead): string | null =>
  head.messageId && keywordsOf(head.flags).$draft ? draftKey(head.messageId) : head.messageId;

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
  /** Unter welchem Schlüssel eine Mail in `known` steht; ohne Angabe ihre Message-ID. */
  keyOf?: (head: MailHead) => string | null;
};

/**
 * Der Stand des Ordners nach dem Lauf; `stopped`, wenn Stalwarts Upload-Grenze erreicht war: Der
 * Stand endet vor der ersten Mail, die Stalwart nicht angenommen hat, dort beginnt der nächste Lauf.
 */
export type FolderSyncResult = { state: FolderState; stopped: boolean };

type Head = { uid: number };

/**
 * Ein Lauf, der an Stalwarts Upload-Grenze anhält, hat die ganze Seite im Voraus gezählt; was ab
 * dem Stopp liegt, kommt im nächsten Lauf wieder und wird dort gezählt.
 */
const uncountFrom = (
  stop: number,
  counts: SyncCounts,
  page: {
    again: Head[];
    tooLarge: Head[];
    batch: Head[];
    taken: { head: Head }[];
    outcome: { ids: (string | null)[]; deferred: number[] };
  },
) => {
  const later = (list: Head[]) => list.filter((head) => head.uid >= stop).length;
  const sent = new Set(page.taken.map(({ head }) => head));
  const failed = [
    ...page.batch.filter((head) => !sent.has(head)),
    ...page.taken
      .filter((_, i) => !page.outcome.ids[i] && !page.outcome.deferred.includes(i))
      .map(({ head }) => head),
  ];
  counts.added -= later(page.again);
  counts.failed -= later(page.tooLarge) + later(failed);
};

/** Gleicht einen Ordner ab. */
export const syncFolder = async ({
  importer,
  source,
  accountId,
  path,
  mailboxId,
  known,
  counts,
  previous,
  save,
  keywordsFor = (head) => keywordsOf(head.flags),
  keyOf = byMessageId,
}: FolderSync): Promise<FolderSyncResult> => {
  let listed = await source.newUids(path, previous?.lastUid ?? 0);
  // A new UIDVALIDITY means the folder was rebuilt: start over (duplicates are skipped).
  if (previous && listed.uidValidity !== previous.uidValidity)
    listed = await source.newUids(path, 0);
  const after = previous?.uidValidity === listed.uidValidity ? (previous.lastUid ?? 0) : 0;
  let state: FolderState = { uidValidity: listed.uidValidity, lastUid: after };
  const uids = listed.uids;
  const knownId = (head: MailHead) => {
    const key = keyOf(head);
    return key ? known.get(key) : undefined;
  };
  for (let start = 0; start < uids.length; start += HEADS_PAGE) {
    const heads = await source.heads(path, uids.slice(start, start + HEADS_PAGE));
    const fresh = heads.filter((head) => !keyOf(head) || !known.has(keyOf(head)!));
    const again = heads.filter((head) => knownId(head));
    await importer.addToFolders(
      accountId,
      Object.fromEntries(again.map((head) => [knownId(head)!, mailboxId])),
    );
    counts.added += again.length;
    // Larger than the limit by the server's own word: not even fetched.
    const fitting = fresh.filter((head) => head.size <= MAX_MAIL_BYTES);
    counts.failed += fresh.length - fitting.length;
    for (const batch of batchesOf(fitting)) {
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
      counts.failed += batch.length - outcome.imported - outcome.deferred.length;
      // The ids follow the mails sent, not the batch: one that did not come leaves a gap there.
      taken.forEach(({ head }, i) => {
        const id = outcome.ids[i];
        const key = keyOf(head);
        if (key && id) known.set(key, id);
      });
      const first = outcome.deferred[0];
      if (first !== undefined) {
        const stop = taken[first]!.head.uid;
        const tooLarge = fresh.filter((head) => !fitting.includes(head));
        uncountFrom(stop, counts, { again, tooLarge, batch, taken, outcome });
        state = {
          uidValidity: listed.uidValidity,
          lastUid: Math.max(state.lastUid ?? 0, stop - 1),
        };
        await save(state);
        return { state, stopped: true };
      }
    }
    state = { uidValidity: listed.uidValidity, lastUid: heads.at(-1)?.uid ?? after };
    await save(state);
  }
  return { state, stopped: false };
};
