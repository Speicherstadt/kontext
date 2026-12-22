/**
 * Time-based one-time codes (RFC 6238) for setting up two-factor sign-in. Stalwart stores the
 * otpauth URL but does not check a first code, so the app checks it before saving, so that nobody
 * locks themselves out with a mistyped secret.
 */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Eine Zahl als `width` Binärziffern. */
const toBits = (value: number, width: number): string => value.toString(2).padStart(width, "0");

/** Base32 ohne Füllzeichen (RFC 4648 §6): fünf Bits je Zeichen, am Ende mit Nullen gefüllt. */
export const toBase32 = (bytes: Uint8Array): string => {
  const bits = Array.from(bytes, (byte) => toBits(byte, 8)).join("");
  return (bits.match(/.{1,5}/g) ?? [])
    .map((group) => BASE32[Number.parseInt(group.padEnd(5, "0"), 2)])
    .join("");
};

/** Die ganzen Bytes eines Base32-Texts, groß oder klein geschrieben; anderes zählt nicht. */
export const fromBase32 = (text: string): Uint8Array<ArrayBuffer> => {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const bits = Array.from(clean, (char) => toBits(BASE32.indexOf(char), 5)).join("");
  return Uint8Array.from(bits.match(/.{8}/g) ?? [], (group) => Number.parseInt(group, 2));
};

export const newSecret = (): string => toBase32(crypto.getRandomValues(new Uint8Array(20)));

export const otpauthUrl = (secret: string, account: string, issuer = "Kontext"): string =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

/** The 6-digit code of a secret at a moment (default: now). */
export const totp = async (secret: string, at: number = Date.now()): Promise<string> => {
  const counter = Math.floor(at / 30_000);
  const message = new Uint8Array(8);
  new DataView(message.buffer).setBigUint64(0, BigInt(counter));
  const key = await crypto.subtle.importKey(
    "raw",
    fromBase32(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const hash = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  const offset = hash[hash.length - 1]! & 15;
  const binary = new DataView(hash.buffer).getUint32(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
};

/** Accepts the code of now and of the 30 seconds before and after (clock drift). */
export const verifyTotp = async (
  secret: string,
  code: string,
  at: number = Date.now(),
): Promise<boolean> => {
  const wanted = code.replace(/\s/g, "");
  for (const shift of [0, -30_000, 30_000]) {
    if ((await totp(secret, at + shift)) === wanted) return true;
  }
  return false;
};
