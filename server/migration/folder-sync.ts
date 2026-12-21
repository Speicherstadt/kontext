/**
 * Taking over one IMAP folder into a Stalwart folder: the UIDs above the last run in pages, mails
 * Stalwart already has (same Message-ID) only get the folder, new ones are imported. Shared by the
 * move from Gmail & Co. (sync-runner.ts) and external accounts (server/external/fetcher.ts).
 */

import { addBySize } from "./batch";
import { imapCategories } from "./categories";
import { keywordsOf } from "./imap-folders";
import { type ImapSource, MAX_MAIL_BYTES, type MailHead } from "./imap-source";
import { draftKey, type Importer, type MailToImport } from "./importer";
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

/** Was seit dem letzten Lauf im Ordner neu ist. */
const listNew = async (source: ImapSource, path: string, previous: FolderState | undefined) => {
  const listed = await source.newUids(path, previous?.lastUid ?? 0);
  // A new UIDVALIDITY means the folder was rebuilt: start over (duplicates are skipped).
  return previous && listed.uidValidity !== previous.uidValidity ? source.newUids(path, 0) : listed;
};

type Taking = Required<Omit<FolderSync, "previous" | "save">>;

/** Importiert einen Stapel Mails, die das Konto noch nicht hat: was gesendet wurde und was kam. */
const importBatch = async (
  { importer, source, accountId, path, mailboxId, known, counts, keywordsFor, keyOf }: Taking,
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
  counts.failed += batch.length - outcome.imported - outcome.deferred.length;
  // The ids follow the mails sent, not the batch: one that did not come leaves a gap there.
  taken.forEach(({ head }, i) => {
    const id = outcome.ids[i];
    const key = keyOf(head);
    if (key && id) known.set(key, id);
  });
  return { taken, outcome };
};

/**
 * Eine Seite Kopfdaten: bekannte Mails bekommen nur den Ordner, neue werden importiert. Hält
 * Stalwarts Upload-Grenze den Lauf an, kommt die UID der ersten Mail zurück, die Stalwart nicht
 * angenommen hat; die Stapel danach werden nicht mehr geholt.
 */
const takePage = async (taking: Taking, heads: MailHead[]): Promise<number | undefined> => {
  const { importer, accountId, mailboxId, known, counts, keyOf } = taking;
  const knownId = (head: MailHead) => {
    const key = keyOf(head);
    return key ? known.get(key) : undefined;
  };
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
    const { taken, outcome } = await importBatch(taking, batch);
    const first = outcome.deferred[0];
    if (first !== undefined) {
      const stop = taken[first]!.head.uid;
      const tooLarge = fresh.filter((head) => !fitting.includes(head));
      uncountFrom(stop, counts, { again, tooLarge, batch, taken, outcome });
      return stop;
    }
  }
  return undefined;
};

/** Gleicht einen Ordner ab. */
export const syncFolder = async ({
  previous,
  save,
  keywordsFor = (head) => keywordsOf(head.flags),
  keyOf = byMessageId,
  ...rest
}: FolderSync): Promise<FolderSyncResult> => {
  const { source, path } = rest;
  const taking = { ...rest, keywordsFor, keyOf };
  const listed = await listNew(source, path, previous);
  const after = previous?.uidValidity === listed.uidValidity ? (previous.lastUid ?? 0) : 0;
  // let: Der Stand nach der letzten Seite; die Schleife schreibt ihn fort und gibt ihn zurück.
  let state: FolderState = { uidValidity: listed.uidValidity, lastUid: after };
  // let: Anfang der Seite in den UIDs. Die Schleife endet früh an Stalwarts Upload-Grenze; eine
  // Faltung über alle Seitenanfänge liefe danach leer bis zum Ende weiter.
  for (let start = 0; start < listed.uids.length; start += HEADS_PAGE) {
    const heads = await source.heads(path, listed.uids.slice(start, start + HEADS_PAGE));
    const stop = await takePage(taking, heads);
    const lastUid =
      stop === undefined ? (heads.at(-1)?.uid ?? after) : Math.max(state.lastUid ?? 0, stop - 1);
    state = { uidValidity: listed.uidValidity, lastUid };
    await save(state);
    if (stop !== undefined) return { state, stopped: true };
  }
  return { state, stopped: false };
};
