/**
 * Fetches new mail of external accounts (Gmail, GMX, …) into the person's Stalwart account: every
 * two minutes, or on demand, the provider's inbox – or, when asked for, all its folders – over
 * IMAP, read-only. Only mail newer than the connection comes over (unless the person asked for
 * the old mail too); Kontext leads afterwards: read, moved or deleted in Kontext stays in Kontext,
 * the provider keeps its copy untouched.
 */
import type { Sealer } from "../crypto";
import { draftAwareKey, syncFolder } from "../migration/folder-sync";
import { type ImapSource, imapErrorText, type MailHead, openImap } from "../migration/imap-source";
import type { Folder, Importer } from "../migration/importer";
import { folderResolver } from "../migration/resolve";
import { addCounts, type FolderState } from "../migration/syncs";
import { uploadQuotaNotice } from "../migration/upload-quota";
import { earliest, type FetchedFolder, fetchedFolders, statesOf } from "./folders";
import type { ExternalAccount, ExternalStore } from "./store";

export const FETCH_EVERY_MS = 2 * 60 * 1000;

export const QUOTA_NOTICE = uploadQuotaNotice(
  `Kontext versucht es alle ${FETCH_EVERY_MS / 60_000} Minuten erneut und holt den Rest dann von selbst ab.`,
);

const RUN_NOTICE = {
  "login-failed":
    "Die Anmeldung wurde abgelehnt. Wurde das (App-)Passwort geändert? Bitte neu eintragen.",
  quota: QUOTA_NOTICE,
};

export type FetcherDeps = {
  store: ExternalStore;
  importer: Importer;
  sealer: Sealer;
  /** Tests against a local server: IMAP without TLS, any port. */
  allowPlain?: boolean;
  now?: () => number;
};

const DAY_MS = 86_400_000;

/** A folder left out of a run, for the person: which one and the provider's answer. */
export const folderProblem = (path: string, error: unknown): string =>
  `Ordner „${path}“ übersprungen: ${imapErrorText(error)}.`;

/**
 * How far back to look for mails the account already has (against duplicates): for new mail only
 * the day before the oldest of it – a copy that also came straight to Stalwart arrived about then;
 * on a first run or after the provider rebuilt a folder (new UIDVALIDITY, every mail listed
 * again) the whole account (null).
 */
export const checkSince = (
  previous: FolderState | undefined,
  uidValidity: string,
  heads: Pick<MailHead, "internalDate">[],
  now: Date,
): Date | null => {
  if (!previous || previous.uidValidity !== uidValidity) return null;
  const oldest = Math.min(
    now.getTime(),
    ...heads.flatMap((head) => (head.internalDate ? [head.internalDate.getTime()] : [])),
  );
  return new Date(oldest - DAY_MS);
};

/** Whether an account is due for its next fetch. */
export const isDue = (account: ExternalAccount, now: number): boolean =>
  account.status === "active" &&
  (!account.lastRunAt || now - account.lastRunAt.getTime() >= FETCH_EVERY_MS);

type Places = Pick<FetcherDeps, "importer" | "store">;

/** The account's own folder, named after the address (made once). */
const addressFolder = async (
  { importer, store }: Places,
  account: ExternalAccount,
  folders: Folder[],
): Promise<string> => {
  const kept = folders.find((folder) => folder.id === account.folderId);
  if (kept) return kept.id;
  const named = folders.find((f) => f.name === account.email && f.parentId === null);
  const id = named?.id ?? (await importer.createFolder(account.accountId, account.email, null));
  await store.update(account.id, { folderId: id });
  return id;
};

/** Where the mails go: the person's own folders, or below the account's own folder. */
const resolverOf = async (places: Places, account: ExternalAccount) => {
  const { importer } = places;
  const folders = await importer.folders(account.accountId);
  if (account.target === "inbox") {
    if (!folders.some((folder) => folder.role === "inbox"))
      throw new Error("Das Konto hat keinen Posteingang.");
    return folderResolver(importer, account.accountId, folders);
  }
  const root = await addressFolder(places, account, folders);
  return folderResolver(importer, account.accountId, folders, root);
};

type Pending = FetchedFolder & { since: Date | null; count: number };

/**
 * The folders with new mail, the fewest first, each with how far back to look for duplicates; a
 * folder the provider refuses goes into `skipped` with its answer, the others are fetched anyway.
 */
const pendingOf = async (
  source: ImapSource,
  account: ExternalAccount,
  skipped: string[],
  now: Date,
): Promise<Pending[]> => {
  const listed = account.allFolders ? await source.folders() : [];
  const pending: Pending[] = [];
  for (const folder of fetchedFolders(listed, account.allFolders, account.target)) {
    try {
      const previous = account.state[folder.path];
      const peek = await source.newUids(folder.path, previous?.lastUid ?? 0);
      const incremental = previous?.uidValidity === peek.uidValidity;
      if (incremental && !peek.uids.length) continue;
      const heads = incremental ? await source.heads(folder.path, peek.uids) : [];
      const since = checkSince(previous, peek.uidValidity, heads, now);
      pending.push({ ...folder, since, count: peek.uids.length });
    } catch (error) {
      skipped.push(folderProblem(folder.path, error));
    }
  }
  // Little new first: a folder still bringing over its old mail uses up Stalwart's upload quota
  // run after run, and what was sent or arrived since would otherwise wait behind all of it.
  return pending.sort((a, b) => a.count - b.count);
};

export const createFetcher = ({
  store,
  importer,
  sealer,
  allowPlain = false,
  now = Date.now,
}: FetcherDeps) => {
  type RunOutcome = { result: "login-failed" | "quota" | null; skipped: string[] };

  /**
   * Ein Lauf: "login-failed", wenn der Anbieter das Passwort abgelehnt hat, "quota", wenn er an
   * Stalwarts Upload-Grenze angehalten hat (der Rest folgt in den nächsten Läufen); dazu die
   * übersprungenen Ordner mit Grund.
   */
  const fetchOne = async (account: ExternalAccount): Promise<RunOutcome> => {
    const skipped: string[] = [];
    const opened = await openImap(
      { host: account.imapHost, port: account.imapPort },
      { user: account.login, password: await sealer.open(account.secret) },
      allowPlain,
    );
    if (!opened.ok) {
      if (opened.error.reason !== "login") throw new Error(opened.error.message);
      return { result: "login-failed", skipped };
    }
    const source = opened.value;
    try {
      const pending = await pendingOf(source, account, skipped, new Date(now()));
      if (!pending.length) return { result: null, skipped };
      const since = earliest(pending.map((folder) => folder.since));
      // Entwürfe getrennt: Eine gesendete Mail, deren Entwurf schon im Konto liegt, ist eine eigene
      // Mail. Nur hier, beim Umzug bleibt der Abgleich, wie er ist (Beschluss in #484).
      const known = await importer.knownMessageIds(account.accountId, since ?? undefined, true);
      const resolve = await resolverOf({ importer, store }, account);
      // Kopie: Das Konto behält den Stand, mit dem der Lauf begonnen hat.
      const states = statesOf(account.state);
      // let: Der gespeicherte Stand; gezählt wird nur, was mit seiner Seite gespeichert ist. Was
      // ein Abbruch nicht mehr speichert, zählt der nächste Lauf.
      let counts = account.counts;
      for (const folder of pending) {
        try {
          const synced = await syncFolder({
            importer,
            source,
            accountId: account.accountId,
            path: folder.path,
            mailboxId: await resolve(folder.target),
            known,
            previous: account.state[folder.path],
            save: async (state, counted) => {
              counts = addCounts(counts, counted);
              states[folder.path] = state;
              await store.update(account.id, { state: states, counts });
            },
            keyOf: draftAwareKey,
          });
          states[folder.path] = synced.state;
          if (synced.stopped) {
            await store.update(account.id, { state: states, counts });
            return { result: "quota", skipped };
          }
        } catch (error) {
          // Was vor dem Fehler ankam, ist seitenweise gespeichert; der nächste Lauf versucht es erneut.
          skipped.push(folderProblem(folder.path, error));
        }
      }
      await store.update(account.id, { state: states, counts });
      return { result: null, skipped };
    } finally {
      await source.close();
    }
  };

  const run = async (id: string): Promise<void> => {
    const account = await store.get(id);
    if (account?.status !== "active") return;
    await store.update(id, { status: "running", lastError: null });
    try {
      const { result, skipped } = await fetchOne(account);
      const notes = [...(result ? [RUN_NOTICE[result]] : []), ...skipped];
      await store.update(id, {
        status: result === "login-failed" ? "login-failed" : "active",
        lastRunAt: new Date(now()),
        lastError: notes.length ? notes.join(" ") : null,
      });
    } catch (error) {
      await store.update(id, {
        status: "active",
        lastRunAt: new Date(now()),
        lastError: imapErrorText(error),
      });
    }
  };

  // let: Die Warteschlange lebt über die Aufrufe hinweg: ein Abruf nach dem anderen, wegen des
  // kleinen Servers und der Verbindungsgrenzen der Anbieter.
  let queue = Promise.resolve();
  const waiting = new Set<string>();
  const enqueue = (id: string): Promise<void> => {
    if (waiting.has(id)) return queue;
    waiting.add(id);
    queue = queue
      .then(() => run(id))
      .catch(() => undefined)
      .finally(() => waiting.delete(id));
    return queue;
  };

  /** Every 30 seconds: the accounts whose last fetch is older than two minutes. */
  const start = async () => {
    for (const account of await store.list()) {
      if (account.status === "running") await store.update(account.id, { status: "active" });
    }
    const tick = async () => {
      for (const account of await store.list()) if (isDue(account, now())) void enqueue(account.id);
    };
    void tick();
    return setInterval(() => void tick().catch(() => undefined), 30_000);
  };

  return { enqueue, start };
};

export type Fetcher = ReturnType<typeof createFetcher>;
