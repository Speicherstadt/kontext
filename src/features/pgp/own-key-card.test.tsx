import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { EncryptionAtRest } from "@/jmap/encryption-at-rest";
import { OwnKeyCard } from "./own-key-card";

const calls = vi.hoisted(() => [] as string[]);
const atRest = vi.hoisted(() => ({ state: { "@type": "Disabled" } as EncryptionAtRest }));
const refuse = vi.hoisted(() => ({ off: false }));
vi.mock("@/jmap/encryption-at-rest", () => ({
  getEncryptionAtRest: async () => atRest.state,
  setEncryptionAtRest: async (_client: unknown, value: EncryptionAtRest) => {
    if (refuse.off) throw new Error("Stalwart sagt nein");
    calls.push(`at-rest ${value["@type"]}`);
    atRest.state = value;
  },
  forgetPublicKey: async (_client: unknown, fingerprint: string) =>
    void calls.push(`forget ${fingerprint}`),
}));
vi.mock("./queries", () => ({
  useOwnKey: () => ({
    isPending: false,
    data: { email: "sandra@w.test", fingerprint: "abcd", publicKey: "pub", passkeys: [] },
  }),
  usePgpActions: () => ({ removeOwn: async () => void calls.push("remove key") }),
  keepUnlocked: () => {},
  useUnlockedKey: () => null,
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/auth/session", () => ({ useSession: () => ({ data: null }) }));
vi.mock("@/mail-core/use-send-account", () => ({ useSendAccount: () => ({ myName: "" }) }));
vi.mock("../settings/queries", () => ({ usePersonalAccountId: () => "a" }));
const show = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show }) }));

const renderCard = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <OwnKeyCard />
      </ConfirmProvider>
    </QueryClientProvider>,
  );

/** „Schlüssel löschen“ at the card, then the same in the question that follows. */
const deleteKey = async (answer = "Schlüssel löschen") => {
  fireEvent.click(screen.getByRole("button", { name: "Schlüssel löschen" }));
  const question = await screen.findByRole("alertdialog", { name: /Schlüssel wirklich löschen/ });
  fireEvent.click(within(question).getByRole("button", { name: answer }));
};

describe("deleting one's own key", () => {
  beforeEach(() => {
    calls.length = 0;
    refuse.off = false;
    show.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("first stops the server encrypting new mails for it", async () => {
    // Otherwise Stalwart goes on encrypting every new mail for a key nobody holds any more.
    atRest.state = { "@type": "Enabled", publicKey: "k1" };
    renderCard();
    await deleteKey();
    await waitFor(() => expect(calls).toEqual(["at-rest Disabled", "forget abcd", "remove key"]));
  });

  it("keeps the key when the server cannot be switched off", async () => {
    atRest.state = { "@type": "Enabled", publicKey: "k1" };
    refuse.off = true;
    renderCard();
    await deleteKey();
    await waitFor(() =>
      expect(show).toHaveBeenCalledWith(expect.stringContaining("Stalwart sagt nein"), "error"),
    );
    expect(calls).toEqual([]);
  });

  it("takes its registration off the server, also when it does not encrypt", async () => {
    // Stalwart keeps at most 5 public keys per account (crates/registry/src/schema/structs_impl.rs,
    // `max_public_keys: Some(5u64)`): without this, the sixth new key could not be switched on.
    atRest.state = { "@type": "Disabled" };
    renderCard();
    await deleteKey();
    await waitFor(() => expect(calls).toEqual(["forget abcd", "remove key"]));
  });

  it("keeps the key and the server's encryption with „Abbrechen“", async () => {
    atRest.state = { "@type": "Enabled", publicKey: "k1" };
    renderCard();
    await deleteKey("Abbrechen");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(calls).toEqual([]);
  });
});
