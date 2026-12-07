/**
 * PGP in mails (docs/encryption.md, building block 3): whether a mail is encrypted or signed,
 * reading it – decrypt, check the signature, take the inner MIME apart – and making an encrypted
 * one. OpenPGP.js and postal-mime are loaded only when a mail needs them.
 */
import type { PrivateKey } from "openpgp";
import {
  contentPart,
  type Envelope,
  encryptedMail,
  type MimeAttachment,
  outerEnvelope,
  pgpSignedMail,
  protectHeaders,
} from "./mime";

const openpgp = () => import("openpgp");
const postal = async () => (await import("postal-mime")).default;

const ARMORED = /-----BEGIN PGP MESSAGE-----[\s\S]+?-----END PGP MESSAGE-----/;

export type PgpKind = "encrypted" | "signed" | null;

/** A mail in the list that is encrypted: by its type, or a preview that is cipher text. */
export const encryptedPreview = (
  preview: string | null | undefined,
  contentType?: string | null,
): boolean =>
  /multipart\/encrypted/i.test(contentType ?? "") ||
  (/pkcs7-mime/i.test(contentType ?? "") && !/signed-data/i.test(contentType ?? "")) ||
  /^\s*(Version:\s*1\b|-----BEGIN PGP MESSAGE-----)/.test(preview ?? "");

/** PGP/MIME by the Content-Type (RFC 3156), or an armored message in the text itself. */
export const pgpKind = (contentType: string | null | undefined, text: string): PgpKind => {
  const type = (contentType ?? "").toLowerCase();
  if (type.includes("multipart/encrypted") && type.includes("pgp-encrypted")) return "encrypted";
  if (ARMORED.test(text)) return "encrypted";
  if (type.includes("multipart/signed") && type.includes("pgp-signature")) return "signed";
  return null;
};

/** The preamble of the hull Stalwart writes (crates/crypto/src/pgp/encrypt.rs, MIME_HEADER_END). */
const STALWART_PREAMBLE = "OpenPGP/MIME message (Automatically encrypted by Stalwart)";

/**
 * A mail that only Stalwart encrypted, to keep it encrypted on the server (encryptionAtRest): its
 * hull says so in the preamble. Stalwart never wraps a mail that arrived encrypted
 * (crates/email/src/message/ingest.rs, `protection(message) != Protection::Encrypted`), so the
 * sender sent it as a normal mail.
 */
export const encryptedByStalwart = (raw: string): boolean => {
  const end = raw.search(/\r?\n\r?\n/);
  if (end < 0) return false;
  const headers = raw.slice(0, end).replace(/\r?\n[ \t]+/g, " ");
  const type = /^content-type:(.*)$/im.exec(headers)?.[1] ?? "";
  if (pgpKind(type, "") !== "encrypted") return false;
  const boundary = /boundary="?([^";\s]+)"?/i.exec(type)?.[1];
  if (!boundary) return false;
  const body = raw.slice(end);
  const first = body.indexOf(`\n--${boundary}`);
  const preamble = first < 0 ? body : body.slice(0, first);
  return preamble.split(/\r?\n/).some((line) => line.trim() === STALWART_PREAMBLE);
};

/** Whose signature, and whether it holds. */
export type Signature =
  | { state: "valid"; fingerprint: string }
  | { state: "invalid" }
  | { state: "unknown" }
  | { state: "none" };

export type ReadMail = {
  /** The real subject, from the protected headers inside; null when there are none. */
  subject: string | null;
  text: string;
  html: string | null;
  attachments: { name: string; type: string; bytes: Uint8Array }[];
  signature: Signature;
  /**
   * The literal packet carries the fields Stalwart always writes: binary, no file name, time 0
   * (crates/crypto/src/pgp/encrypt.rs, LITERAL_FIELDS). They lie inside the cipher text, so no one
   * on the way can set them, unlike the preamble (features/pgp/raw-mail.ts `onlyStalwartEncrypted`).
   */
  sealedLikeStalwart: boolean;
};

/** The fields of a literal packet; OpenPGP.js has them but leaves them out of its types. */
type LiteralFields = { format: number; filename: string; date: Date | null };

/** Whether the literal packet has the fields Stalwart writes. */
const sealedLikeStalwart = (literal: LiteralFields | undefined, binary: number) =>
  literal?.format === binary && literal.filename === "" && literal.date?.getTime() === 0;

/** The first signature checked against the sender's known keys. */
const check = async (
  signatures: { verified: Promise<unknown>; keyID: { toHex: () => string } }[],
  keys: string[],
): Promise<Signature> => {
  const [first] = signatures;
  if (!first) return { state: "none" };
  if (!keys.length) return { state: "unknown" };
  try {
    await first.verified;
    const { readKey } = await openpgp();
    const known = await Promise.all(keys.map((armoredKey) => readKey({ armoredKey })));
    const signer = known.find((key) =>
      key.getKeyIDs().some((id) => id.toHex() === first.keyID.toHex()),
    );
    return { state: "valid", fingerprint: signer?.getFingerprint().toUpperCase() ?? "" };
  } catch (error) {
    return /could not find signing key/i.test((error as Error).message)
      ? { state: "unknown" }
      : { state: "invalid" };
  }
};

/** The armored message of an encrypted mail: its encrypted.asc part, or in its text. */
const armoredOf = async (raw: string) => {
  const parsed = await (await postal()).parse(raw);
  for (const attachment of parsed.attachments) {
    const content =
      typeof attachment.content === "string"
        ? attachment.content
        : new TextDecoder().decode(attachment.content);
    const found = content.match(ARMORED)?.[0];
    if (found) return found;
  }
  return (parsed.text ?? "").match(ARMORED)?.[0] ?? raw.match(ARMORED)?.[0] ?? null;
};

/** Decrypts a mail as sent (its whole raw text) with one's unlocked key. */
export const readEncrypted = async (
  raw: string,
  key: PrivateKey,
  senderKeys: string[],
): Promise<ReadMail> => {
  const armoredMessage = await armoredOf(raw);
  if (!armoredMessage) throw new Error("Kein verschlüsselter Inhalt");
  const { enums, readKey, readMessage } = await openpgp();
  const verificationKeys = await Promise.all(
    senderKeys.map((armoredKey) => readKey({ armoredKey })),
  );
  // Decrypted by hand, not with `decrypt`, to see the literal packet's fields as well.
  const decrypted = await (await readMessage({ armoredMessage })).decrypt([key]);
  const signatures = await decrypted.verify(verificationKeys);
  const data = decrypted.getText();
  if (typeof data !== "string") throw new Error("Kein lesbarer Inhalt");
  const signature = await check(signatures, senderKeys);
  const sealed = sealedLikeStalwart(
    decrypted.packets.findPacket(enums.packet.literalData) as unknown as LiteralFields | undefined,
    enums.literal.binary,
  );
  // PGP/MIME holds a whole MIME part; inline PGP only text.
  if (!/^[\w-]+:/m.test(data.slice(0, 500)) || !/content-type:/i.test(data.slice(0, 2000))) {
    return {
      subject: null,
      text: data,
      html: null,
      attachments: [],
      signature,
      sealedLikeStalwart: sealed,
    };
  }
  const inner = await (await postal()).parse(`MIME-Version: 1.0\r\n${data}`);
  return {
    subject: inner.subject ?? null,
    text: inner.text ?? "",
    html: inner.html ?? null,
    attachments: inner.attachments.map((file) => ({
      name: file.filename ?? "Anhang",
      type: file.mimeType,
      bytes:
        typeof file.content === "string"
          ? new TextEncoder().encode(file.content)
          : new Uint8Array(file.content),
    })),
    signature,
    sealedLikeStalwart: sealed,
  };
};

/** The signed part and the signature of a multipart/signed mail (RFC 3156 §5). */
export const signedParts = (raw: string, contentType: string) => {
  const boundary = contentType.match(/boundary\s*=\s*"?([^";]+)"?/i)?.[1];
  if (!boundary) return null;
  const text = raw.replace(/\r?\n/g, "\r\n");
  const marker = `\r\n--${boundary}`;
  const start = text.indexOf(`--${boundary}\r\n`);
  if (start < 0) return null;
  const bodyStart = start + boundary.length + 4;
  const end = text.indexOf(marker, bodyStart);
  const signature = text
    .slice(end)
    .match(/-----BEGIN PGP SIGNATURE-----[\s\S]+?-----END PGP SIGNATURE-----/)?.[0];
  return end > 0 && signature ? { signed: text.slice(bodyStart, end), signature } : null;
};

/** Checks a signed (not encrypted) mail against the sender's known keys. */
export const checkSigned = async (
  raw: string,
  contentType: string,
  senderKeys: string[],
): Promise<Signature> => {
  const parts = signedParts(raw, contentType);
  if (!parts) return { state: "none" };
  const { createMessage, readKey, readSignature, verify } = await openpgp();
  const { signatures } = await verify({
    message: await createMessage({ binary: new TextEncoder().encode(parts.signed) }),
    signature: await readSignature({ armoredSignature: parts.signature }),
    verificationKeys: await Promise.all(senderKeys.map((armoredKey) => readKey({ armoredKey }))),
  });
  return check(signatures, senderKeys);
};

/**
 * A mail encrypted to all recipients and oneself (so the copy in Sent stays readable), signed
 * with one's key: the raw text to send.
 */
export const encryptMail = async ({
  envelope,
  content,
  recipientKeys,
  ownKey,
  id,
}: {
  envelope: Envelope;
  content: { text: string; html: string; attachments: MimeAttachment[] };
  recipientKeys: string[];
  ownKey: PrivateKey;
  id: string;
}): Promise<string> => {
  const { createMessage, encrypt, readKey } = await openpgp();
  const encryptionKeys = [
    ...(await Promise.all(recipientKeys.map((armoredKey) => readKey({ armoredKey })))),
    ownKey.toPublic(),
  ];
  const armored = await encrypt({
    message: await createMessage({ text: protectHeaders(contentPart(content, id), envelope) }),
    encryptionKeys,
    signingKeys: ownKey,
  });
  return encryptedMail(outerEnvelope(envelope), armored as string, id);
};

/**
 * A mail signed with one's key and not encrypted: readable everywhere, and whoever has one's
 * public key can check it came from oneself unchanged.
 */
export const signMail = async ({
  envelope,
  content,
  ownKey,
  id,
}: {
  envelope: Envelope;
  content: { text: string; html: string; attachments: MimeAttachment[] };
  ownKey: PrivateKey;
  id: string;
}): Promise<string> => {
  const { createMessage, sign } = await openpgp();
  // What is signed is the part exactly as it stands in the mail, without its last line break
  // (that belongs to the boundary).
  const entity = contentPart(content, id).replace(/\r\n$/, "");
  const signature = await sign({
    message: await createMessage({ binary: new TextEncoder().encode(entity) }),
    signingKeys: ownKey,
    detached: true,
  });
  return pgpSignedMail(envelope, entity, signature as string, id);
};
