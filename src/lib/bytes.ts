/**
 * Bytes als Text und zurück: ein Zeichen je Byte, base64 und base64url (RFC 4648 §4, §5). Rein;
 * App, Service Worker und Server nutzen dieselben.
 */

/** So viele Bytes nimmt ein Aufruf von String.fromCharCode, ohne den Stack zu sprengen. */
const CHUNK = 0x8000;

/** Ein Zeichen je Byte, wie btoa und node-forge es lesen; in Stücken, auch für große Mails. */
export const bytesToBinary = (bytes: Uint8Array): string =>
  Array.from({ length: Math.ceil(bytes.length / CHUNK) }, (_, index) =>
    String.fromCharCode(...bytes.subarray(index * CHUNK, (index + 1) * CHUNK)),
  ).join("");

export const binaryToBytes = (binary: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(binary, (char) => char.charCodeAt(0));

export const bytesToBase64 = (bytes: Uint8Array): string => btoa(bytesToBinary(bytes));

/** Wirft wie `atob`, wenn der Text kein base64 ist. */
export const base64ToBytes = (text: string): Uint8Array<ArrayBuffer> => binaryToBytes(atob(text));

/** base64url ohne Auffüllen. */
export const toBase64url = (buffer: ArrayBuffer | ArrayBufferView): string => {
  const bytes =
    buffer instanceof ArrayBuffer
      ? new Uint8Array(buffer)
      : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Wirft wie `atob`, wenn der Text kein base64url ist. */
export const fromBase64url = (text: string): Uint8Array<ArrayBuffer> =>
  base64ToBytes(
    text
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(text.length / 4) * 4, "="),
  );

export const concatBytes = (parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  // Der Fold trägt, wo der nächste Teil beginnt; geschrieben wird nur in den neuen Puffer.
  parts.reduce((offset, part) => {
    all.set(part, offset);
    return offset + part.length;
  }, 0);
  return all;
};
