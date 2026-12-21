// @vitest-environment node
import { createHmac } from "node:crypto";
import { readPrivateKey } from "openpgp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createOwnKey, relock, unlockKey } from "@/lib/pgp";
import { passkeyPassphrase, prfInput } from "@/lib/prf";
import { toBase64url } from "@/lib/webauthn";
import {
  lockForPasskey,
  openWithSecret,
  type PasskeyDeps,
  unlockWithPasskey,
} from "./passkey-unlock";
import { type OwnKey, putPasskeyCopy } from "./queries";

afterEach(() => vi.unstubAllGlobals());

const PASSPHRASE = "eine lange Passphrase";

/**
 * Ein Authenticator wie im Browser: Jeder Passkey hat seine eigene PRF (hier HMAC mit einem
 * Schlüssel je Passkey); `prf: false` steht für einen, der kein PRF kann.
 */
const authenticator = (passkeys: { id: number[]; key: string; prf?: boolean }[]) => {
  const requests: CredentialRequestOptions[] = [];
  const outputs: Uint8Array[] = [];
  const chosen = { index: 0 };
  const get: PasskeyDeps["get"] = async (options) => {
    requests.push(options);
    const passkey = passkeys[chosen.index]!;
    const input = options.publicKey?.extensions?.prf?.eval?.first as Uint8Array;
    const output = new Uint8Array(createHmac("sha256", passkey.key).update(input).digest());
    outputs.push(output.slice());
    return {
      rawId: new Uint8Array(passkey.id).buffer,
      getClientExtensionResults: () =>
        passkey.prf === false ? {} : { prf: { results: { first: output } } },
    } as unknown as PublicKeyCredential;
  };
  const deps: PasskeyDeps = {
    get,
    subtle: crypto.subtle,
    random: (length) => crypto.getRandomValues(new Uint8Array(length)),
  };
  const choose = (index: number) => {
    chosen.index = index;
  };
  return { deps, requests, outputs, choose };
};

const failing = (error: Error): PasskeyDeps => ({
  get: async () => {
    throw error;
  },
  subtle: crypto.subtle,
  random: (length) => new Uint8Array(length),
});

/** Jonas' Schlüssel, offen, und wie der Server ihn hält. */
const ownKey = async () => {
  const locked = await createOwnKey("Jonas Weber", "jonas@weber.test", PASSPHRASE);
  const open = await unlockKey(locked.privateKey, PASSPHRASE);
  const own: OwnKey = {
    email: "jonas@weber.test",
    fingerprint: open.getFingerprint().toUpperCase(),
    publicKey: locked.publicKey,
    privateKey: locked.privateKey,
    recoveryKey: locked.recoveryKey,
    passkeys: [],
  };
  return { open, own };
};

const withCopy = (own: OwnKey, copy: { credentialId: string; privateKey: string }): OwnKey => ({
  ...own,
  passkeys: [...own.passkeys, { ...copy, createdAt: "2026-12-19T09:00:00.000Z" }],
});

describe("unlocking one's key with a passkey", () => {
  it("locks it for the chosen passkey and opens it with that passkey alone", async () => {
    const { open, own } = await ownKey();
    const passkey = authenticator([{ id: [1, 2, 3], key: "Werkstatt" }]);

    const setUp = await lockForPasskey(open, passkey.deps);
    if (setUp.state !== "ok") throw new Error(setUp.state);
    expect(setUp.value.credentialId).toBe("AQID");
    // Setting up asks any passkey of the site, with the fixed PRF input.
    expect(passkey.requests[0]?.publicKey?.allowCredentials).toEqual([]);
    const input = passkey.requests[0]?.publicKey?.extensions?.prf?.eval?.first as Uint8Array;
    expect([...input]).toEqual([...(await prfInput())]);
    // The copy is locked, and it is the same key.
    const copy = await readPrivateKey({ armoredKey: setUp.value.privateKey });
    expect(copy.isDecrypted()).toBe(false);
    expect(copy.getFingerprint()).toBe(open.getFingerprint());

    const unlocked = await unlockWithPasskey(withCopy(own, setUp.value), passkey.deps);
    if (unlocked.state !== "ok") throw new Error(unlocked.state);
    expect(unlocked.value.isDecrypted()).toBe(true);
    expect(unlocked.value.getFingerprint()).toBe(open.getFingerprint());
    // Unlocking offers only the passkeys with a copy.
    expect(
      passkey.requests[1]?.publicKey?.allowCredentials?.map((allowed) =>
        toBase64url(allowed.id as Uint8Array),
      ),
    ).toEqual(["AQID"]);
  });

  it("sends the server only the locked copy: neither the PRF result nor the passphrase", async () => {
    const { open } = await ownKey();
    const passkey = authenticator([{ id: [1, 2, 3], key: "Werkstatt" }]);
    const setUp = await lockForPasskey(open, passkey.deps);
    if (setUp.state !== "ok") throw new Error(setUp.state);
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetch);

    await putPasskeyCopy(setUp.value);

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("/api/pgp/me/passkeys");
    const body = String(init?.body);
    expect(Object.keys(JSON.parse(body))).toEqual(["credentialId", "privateKey"]);
    const output = passkey.outputs[0]!;
    const passphrase = await passkeyPassphrase({ credentialId: "AQID", output: output.slice() });
    for (const secret of [
      passphrase,
      toBase64url(output),
      Buffer.from(output).toString("base64"),
      Buffer.from(output).toString("hex"),
      JSON.stringify([...output]),
    ]) {
      expect(body).not.toContain(secret);
    }
  });

  it("keeps the passkey copy fitting after a new passphrase", async () => {
    const { open, own } = await ownKey();
    const passkey = authenticator([{ id: [1, 2, 3], key: "Werkstatt" }]);
    const setUp = await lockForPasskey(open, passkey.deps);
    if (setUp.state !== "ok") throw new Error(setUp.state);
    // A new passphrase locks the same open key anew (own-key-card.tsx); the passkey copy stays.
    const renewed = { ...own, privateKey: await relock(open, "eine ganz neue Passphrase") };
    const unlocked = await unlockWithPasskey(withCopy(renewed, setUp.value), passkey.deps);
    expect(unlocked.state).toBe("ok");
  });

  it("says a passkey cannot unlock when it gives no PRF result or has no copy", async () => {
    const { open, own } = await ownKey();
    const withoutPrf = authenticator([{ id: [4], key: "Alt", prf: false }]);
    expect(await lockForPasskey(open, withoutPrf.deps)).toEqual({ state: "cannot" });

    const passkeys = authenticator([
      { id: [1, 2, 3], key: "Werkstatt" },
      { id: [9], key: "Fremd" },
      { id: [1, 2, 3], key: "Werkstatt", prf: false },
    ]);
    const setUp = await lockForPasskey(open, passkeys.deps);
    if (setUp.state !== "ok") throw new Error(setUp.state);
    const withPasskey = withCopy(own, setUp.value);
    passkeys.choose(1);
    expect(await unlockWithPasskey(withPasskey, passkeys.deps)).toEqual({ state: "cannot" });
    passkeys.choose(2);
    expect(await unlockWithPasskey(withPasskey, passkeys.deps)).toEqual({ state: "cannot" });
  });

  it("tells a closed dialog from a failure", async () => {
    const { open, own } = await ownKey();
    const closed = failing(new DOMException("closed", "NotAllowedError"));
    expect(await lockForPasskey(open, closed)).toEqual({ state: "cancelled" });
    expect(await unlockWithPasskey(own, closed)).toEqual({ state: "cancelled" });
    expect(await unlockWithPasskey(own, failing(new Error("kaputt")))).toEqual({
      state: "failed",
    });
  });

  it("forgets the secret once used, also when it opens nothing", async () => {
    const { own } = await ownKey();
    const secret = { credentialId: "AQID", output: new Uint8Array(32).fill(5) };
    expect(await openWithSecret(own, secret)).toBeNull();
    expect([...secret.output]).toEqual(Array(32).fill(0));
  });
});
