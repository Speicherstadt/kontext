import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PasskeyUnlockSetting } from "./passkey-unlock-setting";
import type { OwnKey } from "./queries";

const offered = vi.hoisted(() => ({ prf: false }));
const removed = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@/lib/prf", async (original) => ({
  ...(await original<typeof import("@/lib/prf")>()),
  prfOffered: async () => offered.prf,
}));
vi.mock("./queries", () => ({
  usePgpActions: () => ({ removePasskeyCopy: removed, setPasskeyCopy: vi.fn() }),
  currentUnlocked: () => null,
  keepUnlocked: vi.fn(),
  useOwnKey: () => ({ data: null }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

const own = (credentialIds: string[]): OwnKey => ({
  email: "jonas@weber.test",
  fingerprint: "ABCD",
  publicKey: "pub",
  privateKey: "by passphrase",
  recoveryKey: "by code",
  passkeys: credentialIds.map((credentialId) => ({
    credentialId,
    privateKey: "locked",
    createdAt: "2026-12-19T09:00:00.000Z",
  })),
});

const renderSetting = (key: OwnKey) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PasskeyUnlockSetting own={key} />
    </QueryClientProvider>,
  );

const SET_UP = "Mit Passkey entsperren einrichten";

afterEach(() => {
  cleanup();
  removed.mockClear();
});

describe("„Mit Passkey entsperren“ in the settings", () => {
  it("does not appear without PRF in the browser", async () => {
    offered.prf = false;
    const { container } = renderSetting(own([]));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(container.innerHTML).toBe("");
  });

  it("offers setting it up where the browser has PRF", async () => {
    offered.prf = true;
    renderSetting(own([]));
    expect(await screen.findByRole("button", { name: SET_UP })).toBeTruthy();
  });

  it("lists the passkeys set up, and lets one remove them even without PRF", async () => {
    offered.prf = false;
    renderSetting(own(["AQID"]));
    const list = await screen.findByRole("list", {
      name: "Passkeys, die deinen Schlüssel entsperren",
    });
    expect(list.textContent).toContain("eingerichtet am");
    expect(screen.queryByRole("button", { name: SET_UP })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Entfernen" }));
    await waitFor(() => expect(removed).toHaveBeenCalledWith("AQID"));
  });
});
