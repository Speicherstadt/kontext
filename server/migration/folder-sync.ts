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
  previous: FolderState | undefined;
  /**
   * Nach jeder Seite, auch einer abgebrochenen: der neue Stand des Ordners, ab dem der nächste Lauf
   * weitermacht, und was bis dahin dazukam. Nur beides zusammen gespeichert zählt jede Mail einmal.
   */
  save: (state: FolderState, counted: SyncCounts) => Promise<void>;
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

/** Was seit dem letzten Lauf im Ordner neu ist. */
const listNew = async (source: ImapSource, path: string, previous: FolderState | undefined) => {
  const listed = await source.newUids(path, previous?.lastUid ?? 0);
  // A new UIDVALIDITY means the folder was rebuilt: start over (duplicates are skipped).
  return previous && listed.uidValidity !== previous.uidValidity ? source.newUids(path, 0) : listed;
};

type Taking = Required<Omit<FolderSync, "previous" | "save">>;

/**
 * Importiert einen Stapel Mails, die das Konto noch nicht hat: welche ankamen und, an Stalwarts
 * Upload-Grenze, die UID der ersten, die Stalwart nicht angenommen hat; dazu die Kategorien, die
 * nicht mehr in das Konto passten.
 */
const importBatch = async (
  { importer, source, accountId, path, mailboxId, known, keywordsFor, keyOf }: Taking,
  batch: MailHead[],
): Promise<{ imported: MailHead[]; leftOut: string[]; stop: number | undefined }> => {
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
  // The ids follow the mails sent, not the batch: one that did not come leaves a gap there.
  taken.forEach(({ head }, i) => {
    const id = outcome.ids[i];
    const key = keyOf(head);
    if (key && id) known.set(key, id);
  });
  const first = outcome.deferred[0];
  return {
    imported: taken.flatMap(({ head }, i) => (outcome.ids[i] ? [head] : [])),
    leftOut: outcome.categoriesLeftOut ?? [],
    stop: first === undefined ? undefined : taken[first]!.head.uid,
  };
};

/** Wo eine Seite endet, wenn nicht an ihrem Ende: vor dieser UID; `error`, wenn ein Stapel scheiterte. */
type Halt = { stop: number | undefined; error?: unknown };

/** Stapel um Stapel; nach einem Stopp oder Fehler werden die übrigen nicht mehr geholt. */
const importFresh = async (
  taking: Taking,
  heads: MailHead[],
): Promise<{ imported: MailHead[]; leftOut: string[] } & Halt> => {
  const imported: MailHead[] = [];
  const leftOut: string[] = [];
  for (const batch of batchesOf(heads)) {
    try {
      const outcome = await importBatch(taking, batch);
      imported.push(...outcome.imported);
      leftOut.push(...outcome.leftOut);
      if (outcome.stop !== undefined) return { imported, leftOut, stop: outcome.stop };
    } catch (error) {
      return { imported, leftOut, stop: batch[0]!.uid, error };
    }
  }
  return { imported, leftOut, stop: undefined };
};

/**
 * Eine Seite Kopfdaten: bekannte Mails bekommen nur den Ordner, neue werden importiert. Hält
 * Stalwarts Upload-Grenze oder ein Fehler den Lauf an (`stop`), zählt nur, was davor liegt: Ab dort
 * kommt alles im nächsten Lauf wieder und wird dann gezählt.
 */
const takePage = async (
  taking: Taking,
  heads: MailHead[],
): Promise<{ counted: SyncCounts } & Halt> => {
  const { importer, accountId, mailboxId, known, keyOf } = taking;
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
  // Larger than the limit by the server's own word: not even fetched.
  const fitting = fresh.filter((head) => head.size <= MAX_MAIL_BYTES);
  const { imported, leftOut, stop, error } = await importFresh(taking, fitting);
  const done = (list: MailHead[]) =>
    stop === undefined ? list.length : list.filter((head) => head.uid < stop).length;
  return {
    counted: {
      imported: done(imported),
      added: done(again),
      failed: done(fresh) - done(imported),
      ...(leftOut.length ? { categoriesLeftOut: leftOut } : {}),
    },
    stop,
    error,
  };
};

/**
 * Gleicht einen Ordner ab. Scheitert ein Stapel, ist gespeichert, was davor ankam; nur in einem neu
 * aufgebauten Ordner (neue UIDVALIDITY) beginnt der nächste Lauf wieder nach der letzten ganzen Seite.
 */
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
  const rebuilt = previous !== undefined && previous.uidValidity !== listed.uidValidity;
  const after = rebuilt ? 0 : (previous?.lastUid ?? 0);
  // let: Der Stand nach der letzten Seite; die Schleife schreibt ihn fort und gibt ihn zurück.
  let state: FolderState = { uidValidity: listed.uidValidity, lastUid: after };
  // let: Anfang der Seite in den UIDs. Die Schleife endet früh an Stalwarts Upload-Grenze; eine
  // Faltung über alle Seitenanfänge liefe danach leer bis zum Ende weiter.
  for (let start = 0; start < listed.uids.length; start += HEADS_PAGE) {
    const heads = await source.heads(path, listed.uids.slice(start, start + HEADS_PAGE));
    const { counted, stop, error } = await takePage(taking, heads);
    // Der alte Stand bleibt: Nur an ihm erkennt der Abruf, dass er das ganze Konto nach Dubletten
    // absuchen muss (`checkSince` in external/fetcher.ts).
    if (error !== undefined && rebuilt) throw error;
    const lastUid =
      stop === undefined ? (heads.at(-1)?.uid ?? after) : Math.max(state.lastUid ?? 0, stop - 1);
    state = { uidValidity: listed.uidValidity, lastUid };
    await save(state, counted);
    if (error !== undefined) throw error;
    if (stop !== undefined) return { state, stopped: true };
  }
  return { state, stopped: false };
};
