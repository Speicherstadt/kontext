import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { holdSignInSecret, takeSignInSecret } from "@/lib/prf";
import type { OwnKey } from "./queries";

const state = vi.hoisted(() => ({
  own: undefined as OwnKey | null | undefined,
  unlocked: null as unknown,
}));
const keepUnlocked = vi.hoisted(() => vi.fn());
const unlockKey = vi.hoisted(() => vi.fn());
vi.mock("./queries", () => ({
  useOwnKey: () => ({ data: state.own, isError: false }),
  currentUnlocked: () => state.unlocked,
  keepUnlocked,
}));
vi.mock("@/lib/pgp", () => ({ unlockKey, relock: vi.fn() }));

const { useUnlockAfterSignIn } = await import("./passkey-unlock");

const OPEN_KEY = { isDecrypted: () => true };
const own = (credentialIds: string[]): OwnKey => ({
  email: "jonas@weber.test",
  fingerprint: "ABCD",
  publicKey: "pub",
  privateKey: "by passphrase",
  recoveryKey: "by code",
  passkeys: credentialIds.map((credentialId) => ({
    credentialId,
    privateKey: `by ${credentialId}`,
    createdAt: "",
  })),
});
const secret = () => ({ credentialId: "AQ", output: new Uint8Array(32).fill(1) });

afterEach(() => {
  keepUnlocked.mockReset();
  unlockKey.mockReset();
  state.own = undefined;
  state.unlocked = null;
  takeSignInSecret();
});

describe("after signing in with a passkey", () => {
  it("opens the key with that passkey's copy once it is loaded, without asking", async () => {
    unlockKey.mockResolvedValue(OPEN_KEY);
    const held = secret();
    holdSignInSecret(held);
    const { rerender } = renderHook(() => useUnlockAfterSignIn());
    expect(keepUnlocked).not.toHaveBeenCalled();

    state.own = own(["AQ"]);
    rerender();
    await waitFor(() => expect(keepUnlocked).toHaveBeenCalledWith(OPEN_KEY));
    expect(unlockKey.mock.calls[0]![0]).toBe("by AQ");
    // Forgotten right away: in memory overwritten, not to be taken again.
    expect([...held.output]).toEqual(Array(32).fill(0));
    expect(takeSignInSecret()).toBeNull();
  });

  it("forgets the secret when there is no key or no copy for this passkey", async () => {
    for (const loaded of [null, own(["BB"])]) {
      const held = secret();
      holdSignInSecret(held);
      state.own = loaded;
      renderHook(() => useUnlockAfterSignIn());
      await waitFor(() => expect([...held.output]).toEqual(Array(32).fill(0)));
      expect(takeSignInSecret()).toBeNull();
    }
    expect(unlockKey).not.toHaveBeenCalled();
    expect(keepUnlocked).not.toHaveBeenCalled();
  });

  it("leaves a key that is already open alone", async () => {
    const held = secret();
    holdSignInSecret(held);
    state.unlocked = OPEN_KEY;
    state.own = own(["AQ"]);
    renderHook(() => useUnlockAfterSignIn());
    await waitFor(() => expect(takeSignInSecret()).toBeNull());
    expect([...held.output]).toEqual(Array(32).fill(0));
    expect(unlockKey).not.toHaveBeenCalled();
  });
});
