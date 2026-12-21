import { afterEach, describe, expect, it, vi } from "vitest";
import {
  holdSignInSecret,
  PRF_PURPOSE,
  passkeyPassphrase,
  prfExtension,
  prfInput,
  prfOffered,
  prfRequest,
  prfSecret,
  takeSignInSecret,
  wipe,
} from "./prf";
import { toBase64url } from "./webauthn";

afterEach(() => vi.unstubAllGlobals());

const output = (fill: number) => new Uint8Array(32).fill(fill);
const secret = (fill = 7, credentialId = "AQID") => ({ credentialId, output: output(fill) });

/** Eine Antwort des Browsers, mit oder ohne PRF-Ergebnis. */
const credentialWith = (rawId: number[], first?: Uint8Array) =>
  ({
    rawId: new Uint8Array(rawId).buffer,
    getClientExtensionResults: () => (first ? { prf: { results: { first } } } : {}),
  }) as unknown as PublicKeyCredential;

describe("the PRF input", () => {
  it("is SHA-256 of the purpose, fixed and not secret", async () => {
    const expected = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(PRF_PURPOSE)),
    );
    expect([...(await prfInput())]).toEqual([...expected]);
    expect(prfExtension(expected)).toEqual({ prf: { eval: { first: expected } } });
  });

  it("asks only the passkeys with a copy, with the user verified", async () => {
    const input = await prfInput();
    const request = prfRequest(input, ["AQID"], (length) => new Uint8Array(length).fill(9));
    expect(request.publicKey?.userVerification).toBe("required");
    expect(request.publicKey?.challenge).toEqual(new Uint8Array(32).fill(9));
    expect(
      request.publicKey?.allowCredentials?.map((allowed) => [...(allowed.id as Uint8Array)]),
    ).toEqual([[1, 2, 3]]);
    expect(request.publicKey?.extensions).toEqual({ prf: { eval: { first: input } } });
  });
});

describe("the secret from the passkey", () => {
  it("is the PRF result with the credential ID, or null without one", () => {
    const first = output(3);
    expect(prfSecret(credentialWith([1, 2, 3], first))).toEqual({
      credentialId: "AQID",
      output: first,
    });
    expect(prfSecret(credentialWith([1, 2, 3]))).toBeNull();
    // A browser without extension results at all.
    expect(prfSecret({ rawId: new Uint8Array([1]).buffer } as PublicKeyCredential)).toBeNull();
  });

  it("keeps its own copy, which wipe overwrites", () => {
    const first = output(3);
    const found = prfSecret(credentialWith([1], first))!;
    wipe(found);
    expect([...found.output]).toEqual(Array(32).fill(0));
    expect(first[0]).toBe(3);
  });
});

describe("passkeyPassphrase (HKDF-SHA-256)", () => {
  it("gives the same passphrase for the same result, 256 bits as base64url", async () => {
    const first = await passkeyPassphrase(secret());
    expect(first).toBe(await passkeyPassphrase(secret()));
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("differs with another PRF result or another passkey", async () => {
    const base = await passkeyPassphrase(secret());
    expect(await passkeyPassphrase(secret(8))).not.toBe(base);
    expect(await passkeyPassphrase(secret(7, "BAUG"))).not.toBe(base);
  });

  it("is not the PRF result itself", async () => {
    expect(await passkeyPassphrase(secret())).not.toBe(toBase64url(output(7)));
  });
});

describe("prfOffered", () => {
  const withWebAuthn = (credentials: object) => {
    vi.stubGlobal(
      "PublicKeyCredential",
      Object.assign(() => undefined, credentials),
    );
    vi.stubGlobal("navigator", { ...navigator, credentials: {} });
  };

  it("follows getClientCapabilities, which names each extension the browser can", async () => {
    withWebAuthn({ getClientCapabilities: async () => ({ "extension:prf": true }) });
    expect(await prfOffered()).toBe(true);
    withWebAuthn({ getClientCapabilities: async () => ({ passkeyPlatformAuthenticator: true }) });
    expect(await prfOffered()).toBe(false);
  });

  it("offers it in a browser without getClientCapabilities, but not without WebAuthn", async () => {
    withWebAuthn({});
    expect(await prfOffered()).toBe(true);
    vi.unstubAllGlobals();
    expect(await prfOffered()).toBe(false);
  });
});

describe("the secret of the sign-in", () => {
  it("is handed out once", () => {
    const held = secret();
    holdSignInSecret(held);
    expect(takeSignInSecret()).toBe(held);
    expect(takeSignInSecret()).toBeNull();
  });
});
