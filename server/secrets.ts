/** Zufällige Geheimnisse des Servers und die Hashes, die von ihnen gespeichert werden. */

/** base64url ohne Auffüllen (RFC 4648 §5). */
export const base64url = (bytes: ArrayBuffer | Uint8Array): string =>
  Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString("base64url");

/** So viele zufällige Bytes, tauglich für URLs. */
export const randomSecret = (bytes = 32): string =>
  base64url(crypto.getRandomValues(new Uint8Array(bytes)));

/** SHA-256 des Textes (UTF-8) als Hex; kein Ersatz für einen langsamen Passwort-Hash. */
export const sha256Hex = async (text: string): Promise<string> =>
  Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).toString(
    "hex",
  );
