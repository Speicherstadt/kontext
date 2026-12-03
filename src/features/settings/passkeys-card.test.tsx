import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PasskeysCard } from "./passkeys-card";

const mocks = vi.hoisted(() => ({
  listPasskeys: vi.fn(),
  deletePasskey: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("@/jmap/passkeys", () => ({
  listPasskeys: () => mocks.listPasskeys(),
  deletePasskey: (_client: unknown, id: string) => mocks.deletePasskey(id),
  createPasskey: vi.fn(),
  passkeyOptions: vi.fn(),
  renamePasskey: vi.fn(),
}));
vi.mock("@/auth/auth", () => ({
  useClient: () => ({}),
  useAuth: () => ({ logout: () => mocks.logout() }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: () => {} }) }));
vi.mock("@/lib/webauthn", () => ({
  creationOptions: vi.fn(),
  isCancelled: () => false,
  passkeysSupported: () => true,
  registrationJson: vi.fn(),
}));

const renderCard = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PasskeysCard />
    </QueryClientProvider>,
  );

describe("PasskeysCard", () => {
  beforeEach(() => {
    mocks.listPasskeys.mockReset();
    mocks.deletePasskey.mockReset();
    mocks.logout.mockReset();
  });

  afterEach(cleanup);

  it("meldet nach dem Löschen eines Passkeys direkt ab, ohne neu zu laden", async () => {
    mocks.listPasskeys.mockResolvedValue([
      { id: "b", description: "Büro-PC", createdAt: "2026-12-03T09:20:11Z" },
    ]);
    mocks.deletePasskey.mockResolvedValue(undefined);
    mocks.logout.mockResolvedValue(undefined);

    renderCard();
    await screen.findByText("Büro-PC");
    expect(mocks.listPasskeys).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Löschen" }));
    expect(screen.getByText(/alle Sitzungen werden abgemeldet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ja, weiter" }));

    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(1));
    expect(mocks.deletePasskey).toHaveBeenCalledWith("b");
    expect(mocks.listPasskeys).toHaveBeenCalledTimes(1);
  });
});
