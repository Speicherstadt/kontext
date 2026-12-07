import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onlyStalwartEncrypted, useEncryptedByStalwart } from "./raw-mail";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/auth/auth", () => ({ useClient: () => ({ download }) }));

/** Stalwart's hull (crates/crypto/src/pgp/encrypt.rs, v1.2.3), the cipher text left out. */
const HULL = [
  "From: anna@weber-haustechnik.test",
  'Content-Type: multipart/encrypted;\r\n\tprotocol="application/pgp-encrypted";\r\n\tboundary="=_b"',
  "",
  "OpenPGP/MIME message (Automatically encrypted by Stalwart)",
  "",
  "--=_b",
  "Content-Type: application/pgp-encrypted",
  "",
  "Version: 1",
  "--=_b--",
  "",
].join("\r\n");

const PGP_MIME = {
  id: "m1",
  blobId: "b1",
  contentType: 'multipart/encrypted; protocol="application/pgp-encrypted"; boundary="=_b"',
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

describe("useEncryptedByStalwart", () => {
  afterEach(() => {
    cleanup();
    download.mockReset();
  });

  it("is not done while the raw mail is still loading, then knows Stalwart's hull", async () => {
    // The composer waits for `done` before it decides on the lock (composer-fill.ts `ready`).
    let deliver: (text: string) => void = () => {};
    download.mockReturnValue(
      new Promise((resolve) => {
        deliver = (text) => resolve({ text: async () => text });
      }),
    );
    const { result } = renderHook(() => useEncryptedByStalwart("a", PGP_MIME), { wrapper });
    await waitFor(() => expect(download).toHaveBeenCalledOnce());
    expect(result.current).toEqual({ done: false, value: false });
    deliver(HULL);
    await waitFor(() => expect(result.current).toEqual({ done: true, value: true }));
  });

  it("counts a raw mail that fails to load as encrypted by the sender", async () => {
    download.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useEncryptedByStalwart("a", PGP_MIME), { wrapper });
    await waitFor(() => expect(result.current).toEqual({ done: true, value: false }));
  });

  it("is done at once for a mail that is not PGP/MIME, without loading it", () => {
    const { result } = renderHook(
      () => useEncryptedByStalwart("a", { ...PGP_MIME, contentType: "text/plain" }),
      { wrapper },
    );
    expect(result.current).toEqual({ done: true, value: false });
    expect(download).not.toHaveBeenCalled();
  });
});

describe("onlyStalwartEncrypted", () => {
  it("trusts the hull while the content was not opened, or was sealed as Stalwart seals it", () => {
    expect(onlyStalwartEncrypted(true, undefined)).toBe(true);
    expect(onlyStalwartEncrypted(true, { signed: false, sealedLikeStalwart: true })).toBe(true);
  });

  it("does not trust a hull around content sealed otherwise: the preamble is set on the way", () => {
    expect(onlyStalwartEncrypted(true, { signed: false, sealedLikeStalwart: false })).toBe(false);
    expect(onlyStalwartEncrypted(true, { signed: false })).toBe(false);
  });

  it("does not trust a hull around content the sender signed: Stalwart never signs", () => {
    // The preamble is outside the cipher text; anyone on the way could add it.
    expect(onlyStalwartEncrypted(true, { signed: true, sealedLikeStalwart: true })).toBe(false);
  });

  it("is false without the hull", () => {
    expect(onlyStalwartEncrypted(false, { signed: false })).toBe(false);
  });
});
