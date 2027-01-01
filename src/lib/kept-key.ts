/**
 * Den entsperrten eigenen Schlüssel auf diesem Gerät behalten, wenn man es wählt (docs/encryption-keys.md):
 * Der Browser erzeugt einen nicht exportierbaren AES-GCM-Schlüssel, verschlüsselt damit den offenen
 * Schlüssel und legt beides mit einer Frist ab. Der Speicher wird übergeben (IndexedDB im Browser,
 * kept-key-store.ts; im Test ein Fake).
 *
 * Nach der Web Cryptography API sind CryptoKey-Objekte „serializable objects“ und behalten dabei
 * [[extractable]]; IndexedDB ist der vorgesehene Ort für sie (W3C Web Cryptography API, „Key
 * Storage“ #concepts-key-storage und „Serialization and deserialization steps“
 * #cryptokey-interface-serializable). Script bekommt so die Bytes des AES-Schlüssels nicht
 * (exportKey wird verweigert), die Platte schützt das aber nicht: Der Browser darf das
 * Schlüsselmaterial unverschlüsselt im Profil ablegen, auch nach dem Löschen noch eine Weile (Web
 * Cryptography API, „Security considerations“). Wer an das Profil kommt oder Script in diesem
 * Origin ausführt, kann den offenen Schlüssel während der Frist also lesen (docs/encryption-keys.md).
 */

/** Wie lange der Schlüssel offen bleibt: bis zum Neuladen (Standard), 8 Stunden, bis zur Abmeldung. */
export type KeepFor = "reload" | "hours" | "signout";

export const KEEP_FOR: readonly KeepFor[] = ["reload", "hours", "signout"];

export const KEEP_HOURS_MS = 8 * 60 * 60 * 1000;

export type KeptRecord = {
  /** Der AES-GCM-Schlüssel, nicht exportierbar. */
  wrapKey: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  sealed: ArrayBuffer;
  /** Wessen Schlüssel: nach einer anderen Anmeldung wird ein fremder nicht geöffnet. */
  fingerprint: string;
  /** Bis wann (ms seit 1970); null: bis zur Abmeldung. */
  until: number | null;
};

/** Ein Eintrag je Gerät; jede Funktion darf mit einem Fehler zurückkommen. */
export type KeptStore = {
  read: () => Promise<KeptRecord | undefined>;
  write: (record: KeptRecord) => Promise<void>;
  remove: () => Promise<void>;
};

export type KeptDeps = {
  store: KeptStore;
  crypto: Pick<Crypto, "subtle" | "getRandomValues">;
  now: number;
};

/** Das Ende der Frist; undefined: nichts behalten. */
export const keptUntil = (keepFor: KeepFor, now: number): number | null | undefined =>
  keepFor === "hours" ? now + KEEP_HOURS_MS : keepFor === "signout" ? null : undefined;

export const expired = (record: Pick<KeptRecord, "until">, now: number): boolean =>
  record.until !== null && now >= record.until;

/** Löscht den Eintrag; ein Fehler des Speichers zählt als gelöscht (es gibt nichts zu tun). */
export const forgetKey = (store: KeptStore): Promise<void> => store.remove().catch(() => undefined);

/** Behalten bis `until` (null: bis zur Abmeldung), nicht gewählt, oder ohne Erfolg. */
export type KeepResult = { state: "kept"; until: number | null } | { state: "off" | "failed" };

/**
 * Behält den offenen Schlüssel (seine Bytes, OpenPGP `write()`) nach der Wahl. „Bis zum Neuladen“
 * speichert nichts und löscht, was noch liegt; ohne Speicher oder WebCrypto bleibt es dabei.
 */
export const keepKey = async (
  deps: KeptDeps,
  keepFor: KeepFor,
  key: { bytes: Uint8Array<ArrayBuffer>; fingerprint: string },
): Promise<KeepResult> => {
  const until = keptUntil(keepFor, deps.now);
  if (until === undefined) {
    await forgetKey(deps.store);
    return { state: "off" };
  }
  try {
    const wrapKey = await deps.crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
    // 96 Bit, neu je Schlüssel (NIST SP 800-38D, 8.2).
    const iv = deps.crypto.getRandomValues(new Uint8Array(12));
    const sealed = await deps.crypto.subtle.encrypt({ name: "AES-GCM", iv }, wrapKey, key.bytes);
    await deps.store.write({ wrapKey, iv, sealed, fingerprint: key.fingerprint, until });
    return { state: "kept", until };
  } catch {
    await forgetKey(deps.store);
    return { state: "failed" };
  }
};

export type Restored = { bytes: Uint8Array<ArrayBuffer>; until: number | null };

/**
 * Der behaltene Schlüssel der Person mit diesem Fingerabdruck, solange die Frist läuft; sonst
 * null. Abgelaufenes, Fremdes und Unlesbares wird gelöscht.
 */
export const restoreKey = async (deps: KeptDeps, fingerprint: string): Promise<Restored | null> => {
  try {
    const record = await deps.store.read();
    if (!record) return null;
    if (expired(record, deps.now) || record.fingerprint !== fingerprint) {
      await forgetKey(deps.store);
      return null;
    }
    const plain = await deps.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: record.iv },
      record.wrapKey,
      record.sealed,
    );
    return { bytes: new Uint8Array(plain), until: record.until };
  } catch {
    await forgetKey(deps.store);
    return null;
  }
};
