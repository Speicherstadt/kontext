/**
 * Ein Geheimnis aus dem Passkey, um den eigenen PGP-Schlüssel zu entsperren (docs/encryption.md,
 * Baustein 2): die WebAuthn-Erweiterung PRF, W3C WebAuthn Level 3,
 * https://www.w3.org/TR/webauthn-3/#prf-extension (gelesen in w3c/webauthn, index.bs).
 *
 * - `get()` nimmt `extensions.prf.eval.first` (beliebige Bytes) und liefert in
 *   `getClientExtensionResults().prf.results.first` 32 Bytes, die nur der Browser sieht. Der Browser
 *   hasht die Eingabe vorher mit SHA-256("WebAuthn PRF" || 0x00 || Eingabe), daher kann keine andere
 *   Seite oder Plattform-Funktion denselben Wert abfragen.
 * - `evalByCredential` gilt nur mit nicht leerem `allowCredentials` (sonst NotSupportedError). Bei
 *   der Anmeldung ist die Liste leer, daher hier überall `eval` mit einem festen Salt je Zweck.
 * - Kann der Authenticator kein PRF, fehlt `results`; das ist kein Fehler, nur kein Geheimnis.
 * - Auf CTAP-Authenticatoren ist PRF deren `hmac-secret`, das ein Passkey beim Anlegen bekommt.
 *   Passkeys, die anders gebaut sind (Plattform-Passkeys), legen die PRF beim ersten Gebrauch an
 *   („or initialize the association if uninitialized“). Ein Sicherheitsschlüssel, der ohne PRF
 *   angelegt wurde, liefert daher womöglich nichts; neue Passkeys fragt Kontext mit `prf: {}` an
 *   (webauthn.ts).
 * - Die Authenticator-Daten enthalten die PRF nie im Klartext; nur `toJSON()` würde `results` mit
 *   ausgeben, das nutzt Kontext nicht (assertionJson in webauthn.ts nimmt nur die Antwortfelder).
 */
import { fromBase64url, toBase64url } from "./bytes";
import { passkeysSupported } from "./webauthn";

/** Der Zweck, gehasht als feste, nicht geheime PRF-Eingabe; eine neue Version gibt neue Werte. */
export const PRF_PURPOSE = "kontext pgp unlock v1";

const utf8 = (text: string) => new TextEncoder().encode(text);

/** Die PRF-Eingabe: SHA-256 des Zwecks. */
export const prfInput = async (subtle: SubtleCrypto = crypto.subtle) =>
  new Uint8Array(await subtle.digest("SHA-256", utf8(PRF_PURPOSE)));

export const prfExtension = (input: BufferSource): AuthenticationExtensionsClientInputs => ({
  prf: { eval: { first: input } },
});

/** Das PRF-Ergebnis eines Passkeys, mit seiner Credential-ID (base64url wie rawId). */
export type PrfSecret = { credentialId: string; output: Uint8Array<ArrayBuffer> };

/** Eine eigene Kopie der Bytes (ArrayBuffer.isView, weil instanceof an Realm-Grenzen scheitert). */
const bytesOf = (source: BufferSource): Uint8Array<ArrayBuffer> =>
  ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice()
    : new Uint8Array(source).slice();

/** Das Geheimnis aus der Antwort des Browsers, oder null, wenn der Passkey kein PRF liefert. */
export const prfSecret = (credential: PublicKeyCredential): PrfSecret | null => {
  const first = credential.getClientExtensionResults?.().prf?.results?.first;
  return first ? { credentialId: toBase64url(credential.rawId), output: bytesOf(first) } : null;
};

/** Überschreibt das Geheimnis im Speicher, sobald es gebraucht wurde. */
export const wipe = (secret: PrfSecret) => void secret.output.fill(0);

/**
 * Die Passphrase, mit der Kontext die Kopie für diesen Passkey sperrt: HKDF-SHA-256 aus dem
 * PRF-Ergebnis, gebunden an Zweck und Credential-ID, als base64url. Gesperrt wird damit wie mit dem
 * Wiederherstellungscode (relock in pgp.ts).
 */
export const passkeyPassphrase = async (
  secret: PrfSecret,
  subtle: SubtleCrypto = crypto.subtle,
): Promise<string> => {
  const material = await subtle.importKey("raw", secret.output, "HKDF", false, ["deriveBits"]);
  const bits = await subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: await prfInput(subtle),
      info: utf8(`${PRF_PURPOSE}\0${secret.credentialId}`),
    },
    material,
    256,
  );
  return toBase64url(new Uint8Array(bits));
};

/**
 * Die Anfrage an den Passkey, nur für das Geheimnis: Die Antwort prüft niemand, entsperren kann
 * nur das PRF-Ergebnis. Ohne rpId gilt die Domain der Seite; das ist die von Stalwart, denn die
 * Anmeldung mit Passkey geht nur vom Origin seiner öffentlichen URL (is_sign_in_origin in
 * crates/common/src/auth/passkey/mod.rs).
 */
export const prfRequest = (
  input: BufferSource,
  allow: string[],
  random: (length: number) => Uint8Array<ArrayBuffer>,
): CredentialRequestOptions => ({
  publicKey: {
    challenge: random(32),
    allowCredentials: allow.map((id) => ({ type: "public-key", id: fromBase64url(id) })),
    userVerification: "required",
    extensions: prfExtension(input),
  },
});

type Capabilities = Record<string, boolean | undefined>;
type WithCapabilities = { getClientCapabilities?: () => Promise<Capabilities> };

/**
 * Ob dieser Browser PRF anbietet. `getClientCapabilities()` nennt jede Erweiterung, die er kann,
 * als `extension:<id>`; fehlt sie dort, darf man annehmen, dass er sie nicht weiterreicht
 * (#sctn-getClientCapabilities). Ältere Browser ohne die Methode können PRF trotzdem (Chrome ab
 * 116): dann zeigen, und ein Passkey ohne Ergebnis wird beim Einrichten klar gemeldet.
 */
export const prfOffered = async (
  credentials: WithCapabilities | undefined = globalThis.PublicKeyCredential,
): Promise<boolean> => {
  if (!credentials || !passkeysSupported()) return false;
  const capabilities = await credentials.getClientCapabilities?.().catch(() => null);
  return capabilities ? capabilities["extension:prf"] === true : true;
};

/**
 * Das Geheimnis der Anmeldung mit Passkey, nur im Speicher dieses Tabs, bis der eigene Schlüssel
 * geladen ist; `takeSignInSecret` gibt es einmal heraus.
 */
const held = new Map<"sign-in", PrfSecret>();

export const holdSignInSecret = (secret: PrfSecret) => void held.set("sign-in", secret);

/** Ob ein Geheimnis der Anmeldung wartet, ohne es herauszugeben. */
export const hasSignInSecret = () => held.has("sign-in");

export const takeSignInSecret = (): PrfSecret | null => {
  const secret = held.get("sign-in") ?? null;
  held.delete("sign-in");
  return secret;
};
