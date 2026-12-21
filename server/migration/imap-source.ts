/**
 * Reading the old mailbox over IMAP (RFC 9051) with imapflow: folders, which mails are new since
 * the last run, and their source. Never changes anything there (folders opened read-only).
 */
import { errorText, imapOptions } from "@speicherstadt/mail";
import { ImapFlow } from "imapflow";
import { NOT_ON_INTERNET, type Pinned, pinHost } from "../internet-host";
import type { ImapFolder } from "./imap-folders";
import type { Endpoint } from "./providers";

export type Login = { user: string; password: string };

/**
 * The largest mail taken over. The size a server announces is its word only, so the source itself
 * is fetched no longer than this: a server cannot fill Kontext's memory with one "small" mail.
 */
export const MAX_MAIL_BYTES = 50 * 1024 * 1024;

/**
 * UIDs als IMAP-Sequenzmenge (RFC 9051 §9, `sequence-set`), lückenlose Folgen als Bereich:
 * „2:5000,5003“ statt jeder Zahl. Server begrenzen die Länge einer Befehlszeile (Dovecot: „Too
 * long argument“), und die UIDs eines großen ersten Laufs gehen in die Tausende.
 */
export const uidSet = (uids: number[]): string =>
  [...new Set(uids)]
    .sort((a, b) => a - b)
    .reduce<[number, number][]>((runs, uid) => {
      const last = runs.at(-1);
      if (last && uid === last[1] + 1) last[1] = uid;
      else runs.push([uid, uid]);
      return runs;
    }, [])
    .map(([from, to]) => (from === to ? String(from) : `${from}:${to}`))
    .join(",");

/**
 * Höchstens so viele UIDs je FETCH, damit auch eine Menge mit vielen Lücken eine kurze Zeile bleibt:
 * RFC 7162 §4 rät Clients, Befehlszeilen auf etwa 8192 Oktette zu begrenzen; 500 zehnstellige UIDs
 * ohne Folge sind mit Kommas rund 5500.
 */
const FETCH_CHUNK = 500;

const chunksOf = (uids: number[]): number[][] =>
  Array.from({ length: Math.ceil(uids.length / FETCH_CHUNK) }, (_, i) =>
    uids.slice(i * FETCH_CHUNK, (i + 1) * FETCH_CHUNK),
  );

/**
 * Ein IMAP-Fehler in Worten, mit der Antwort des Servers, wo eine da ist: imapflow sagt oft nur
 * „Command failed“ und hält die Antwort getrennt (`responseStatus`, `responseText`).
 */
export const imapErrorText = (error: unknown): string => {
  const { responseStatus, responseText } = (error ?? {}) as {
    responseStatus?: string;
    responseText?: string;
  };
  const answer = [responseStatus, responseText].filter(Boolean).join(" ");
  return answer ? `${errorText(error)} (${answer})` : errorText(error);
};

/**
 * Why a connection failed: the login (wrong or revoked app password), the server, or a server
 * that is not on the internet.
 */
export type OpenFailure = { reason: "login" | "server" | "outside"; message: string };

export type MailHead = {
  uid: number;
  messageId: string | null;
  flags: Set<string>;
  internalDate: Date | null;
  size: number;
};

/**
 * Connects; port 993 with TLS, any other port with STARTTLS; only to a server on the internet,
 * at the address that was checked (internet-host.ts). `allowPlain` (tests against the local
 * Stalwart only) also accepts a server without TLS, inside the network.
 */
export const openImap = async (
  endpoint: Endpoint,
  login: Login,
  allowPlain = false,
  pin: (host: string) => Promise<Pinned | null> = pinHost,
): Promise<{ ok: true; value: ImapSource } | { ok: false; error: OpenFailure }> => {
  const target = allowPlain ? { address: endpoint.host } : await pin(endpoint.host);
  if (!target) return { ok: false, error: { reason: "outside", message: NOT_ON_INTERNET } };
  const security = endpoint.port === 993 ? "tls" : allowPlain ? "none" : "starttls";
  const client = new ImapFlow({
    ...imapOptions({
      host: target.address,
      port: endpoint.port,
      security,
      user: login.user,
      password: login.password,
    }),
    ...(allowPlain && endpoint.port !== 993 ? { doSTARTTLS: undefined } : {}),
    ...(target.servername ? { servername: target.servername } : {}),
    emitLogs: false,
  });
  try {
    await client.connect();
  } catch (error) {
    const refused = Boolean((error as { authenticationFailed?: boolean }).authenticationFailed);
    return {
      ok: false,
      error: {
        reason: refused ? "login" : "server",
        message: refused ? "Anmeldung abgelehnt" : imapErrorText(error),
      },
    };
  }
  return { ok: true, value: sourceOf(client) };
};

/** Liest aus einem geöffneten Postfach (exportiert für die Tests). */
export const sourceOf = (client: ImapFlow) => {
  const folders = async (): Promise<ImapFolder[]> =>
    (await client.list()).map((box) => ({
      path: box.path,
      delimiter: box.delimiter,
      specialUse: box.specialUse || undefined,
      flags: box.flags,
    }));

  /** Opens a folder read-only; its UIDVALIDITY and the UIDs above `after`. */
  const newUids = async (path: string, after: number) => {
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      const uidValidity = String(client.mailbox ? client.mailbox.uidValidity : "");
      const found = await client.search({ uid: `${after + 1}:*` }, { uid: true });
      // "n:*" also returns the highest UID when there is nothing above n (RFC 9051 §6.4.4).
      return {
        uidValidity,
        uids: (found || []).filter((uid) => uid > after).sort((a, b) => a - b),
      };
    } finally {
      lock.release();
    }
  };

  const heads = async (path: string, uids: number[]): Promise<MailHead[]> => {
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      const result: MailHead[] = [];
      for (const chunk of chunksOf([...uids].sort((a, b) => a - b))) {
        for await (const message of client.fetch(
          uidSet(chunk),
          { uid: true, flags: true, internalDate: true, size: true, envelope: true },
          { uid: true },
        )) {
          result.push({
            uid: message.uid,
            messageId: message.envelope?.messageId?.replace(/^<|>$/g, "") || null,
            flags: message.flags ?? new Set(),
            internalDate: message.internalDate ? new Date(message.internalDate) : null,
            size: message.size ?? 0,
          });
        }
      }
      // Ein Server beantwortet einen Bereich in eigener Reihenfolge; die Aufrufer zählen auf
      // aufsteigende UIDs (folder-sync.ts: der Stand endet vor der ersten nicht übernommenen Mail).
      return result.sort((a, b) => a.uid - b.uid);
    } finally {
      lock.release();
    }
  };

  const sources = async (path: string, uids: number[]): Promise<Map<number, Uint8Array>> => {
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      const result = new Map<number, Uint8Array>();
      for await (const message of client.fetch(
        uidSet(uids),
        { uid: true, source: { maxLength: MAX_MAIL_BYTES + 1 } },
        { uid: true },
      )) {
        // Longer than the limit: cut off, so not taken (counted as failed).
        if (message.source && message.source.length <= MAX_MAIL_BYTES) {
          result.set(message.uid, new Uint8Array(message.source));
        }
      }
      return result;
    } finally {
      lock.release();
    }
  };

  const close = () => client.logout().catch(() => client.close());

  return { folders, newUids, heads, sources, close };
};

export type ImapSource = ReturnType<typeof sourceOf>;
