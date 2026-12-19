/** OpenPGP keys in Kontext's SQLite: one's own (locked), and those of others one knows. */
import { and, eq } from "drizzle-orm";
import type { Db } from "../db";
import * as schema from "../db/schema";

/** A third copy of the secret key, locked with a secret from this passkey's PRF output. */
export type PasskeyCopy = { credentialId: string; privateKey: string; createdAt: string };

/** The key as the browser sends it: public, locked by passphrase and by recovery code. */
export type OwnKeyInput = {
  email: string;
  fingerprint: string;
  publicKey: string;
  privateKey: string;
  recoveryKey: string;
};

export type OwnKey = OwnKeyInput & { passkeys: PasskeyCopy[] };

export type KnownKey = {
  email: string;
  fingerprint: string;
  publicKey: string;
  source: string;
  previousFingerprint: string | null;
  updatedAt: string;
};

const passkeysOf = async (db: Db, memberId: string): Promise<PasskeyCopy[]> =>
  (
    await db
      .select()
      .from(schema.pgpOwnPasskeys)
      .where(eq(schema.pgpOwnPasskeys.memberId, memberId))
  ).map((row) => ({
    credentialId: row.credentialId,
    privateKey: row.privateKey,
    createdAt: row.createdAt.toISOString(),
  }));

export const createPgpStore = (db: Db) => ({
  own: async (memberId: string): Promise<OwnKey | null> => {
    const [row] = await db.select().from(schema.pgpOwn).where(eq(schema.pgpOwn.memberId, memberId));
    return row
      ? {
          email: row.email,
          fingerprint: row.fingerprint,
          publicKey: row.publicKey,
          privateKey: row.privateKey,
          recoveryKey: row.recoveryKey,
          passkeys: await passkeysOf(db, memberId),
        }
      : null;
  },
  /** Everyone's own public key, for WKD. */
  allOwn: async () =>
    db
      .select({ email: schema.pgpOwn.email, publicKey: schema.pgpOwn.publicKey })
      .from(schema.pgpOwn),
  setOwn: async (memberId: string, key: OwnKeyInput) => {
    const now = new Date();
    await db
      .insert(schema.pgpOwn)
      .values({ memberId, ...key, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: schema.pgpOwn.memberId, set: { ...key, updatedAt: now } });
  },
  /** With all its copies; bun:sqlite runs a transaction synchronously, hence .run(). */
  removeOwn: async (memberId: string) => {
    db.transaction((tx) => {
      tx.delete(schema.pgpOwnPasskeys).where(eq(schema.pgpOwnPasskeys.memberId, memberId)).run();
      tx.delete(schema.pgpOwn).where(eq(schema.pgpOwn.memberId, memberId)).run();
    });
  },
  removePasskeyCopies: async (memberId: string) => {
    await db.delete(schema.pgpOwnPasskeys).where(eq(schema.pgpOwnPasskeys.memberId, memberId));
  },
  /** One copy per passkey: the same passkey again replaces its copy. */
  setPasskeyCopy: async (memberId: string, credentialId: string, privateKey: string) => {
    const now = new Date();
    await db
      .insert(schema.pgpOwnPasskeys)
      .values({ memberId, credentialId, privateKey, createdAt: now })
      .onConflictDoUpdate({
        target: [schema.pgpOwnPasskeys.memberId, schema.pgpOwnPasskeys.credentialId],
        set: { privateKey, createdAt: now },
      });
  },
  removePasskeyCopy: async (memberId: string, credentialId: string) => {
    await db
      .delete(schema.pgpOwnPasskeys)
      .where(
        and(
          eq(schema.pgpOwnPasskeys.memberId, memberId),
          eq(schema.pgpOwnPasskeys.credentialId, credentialId),
        ),
      );
  },
  known: async (memberId: string): Promise<KnownKey[]> =>
    (await db.select().from(schema.pgpKeys).where(eq(schema.pgpKeys.memberId, memberId))).map(
      (row) => ({
        email: row.email,
        fingerprint: row.fingerprint,
        publicKey: row.publicKey,
        source: row.source,
        previousFingerprint: row.previousFingerprint,
        updatedAt: row.updatedAt.toISOString(),
      }),
    ),
  /** Keeps a key for an address; another than before is kept with the earlier one named. */
  remember: async (
    memberId: string,
    key: { email: string; fingerprint: string; publicKey: string; source: string },
  ) => {
    const [current] = await db
      .select()
      .from(schema.pgpKeys)
      .where(and(eq(schema.pgpKeys.memberId, memberId), eq(schema.pgpKeys.email, key.email)));
    const now = new Date();
    if (!current) {
      await db.insert(schema.pgpKeys).values({ memberId, ...key, createdAt: now, updatedAt: now });
      return;
    }
    const changed = current.fingerprint !== key.fingerprint;
    await db
      .update(schema.pgpKeys)
      .set({
        publicKey: key.publicKey,
        source: changed ? key.source : current.source,
        fingerprint: key.fingerprint,
        previousFingerprint: changed ? current.fingerprint : current.previousFingerprint,
        updatedAt: changed || current.publicKey !== key.publicKey ? now : current.updatedAt,
      })
      .where(and(eq(schema.pgpKeys.memberId, memberId), eq(schema.pgpKeys.email, key.email)));
  },
  forget: async (memberId: string, email: string) => {
    await db
      .delete(schema.pgpKeys)
      .where(and(eq(schema.pgpKeys.memberId, memberId), eq(schema.pgpKeys.email, email)));
  },
});

export type PgpStore = ReturnType<typeof createPgpStore>;
