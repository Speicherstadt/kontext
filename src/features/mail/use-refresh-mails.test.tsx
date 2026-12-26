import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FetchPlace, useRefreshMails } from "./use-refresh-mails";

const show = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
  accounts: [] as unknown[],
  run: { isPending: false, mutateAsync: vi.fn(() => Promise.resolve()) },
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show }) }));
vi.mock("@/external-accounts/queries", () => ({ useFetchAllNow: () => state }));
vi.mock("./queries", () => ({ useMailAccounts: () => [{ id: "jonas" }, { id: "info" }] }));

const load = vi.fn((_key: string) => Promise.resolve("neu"));
const setup = async (place?: FetchPlace) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => {
      useQuery({ queryKey: ["jonas", "emails"], queryFn: () => load("jonas") });
      useQuery({ queryKey: ["info", "emails"], queryFn: () => load("info") });
      useQuery({ queryKey: ["session"], queryFn: () => load("session") });
      return useRefreshMails(place);
    },
    { wrapper },
  );
  await waitFor(() => expect(load).toHaveBeenCalledTimes(3));
  load.mockClear();
  return () => act(() => result.current());
};

describe("useRefreshMails", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    state.accounts = [{ email: "j@gmx.test", status: "active", target: "inbox", folderId: null }];
    state.run.isPending = false;
  });

  it("lädt die Mails aller Postfächer neu und sonst nichts", async () => {
    const refresh = await setup();
    await refresh();
    expect(load.mock.calls.flat().sort()).toEqual(["info", "jonas"]);
    expect(state.run.mutateAsync).not.toHaveBeenCalled();
  });

  it("ruft im Posteingang auch die weiteren Postfächer ab", async () => {
    const refresh = await setup({});
    await refresh();
    expect(state.run.mutateAsync).toHaveBeenCalledOnce();
  });

  it("ruft nichts ab, wo „Jetzt abrufen“ nicht steht", async () => {
    const refresh = await setup({ folderId: "f1" });
    await refresh();
    expect(state.run.mutateAsync).not.toHaveBeenCalled();
  });

  it("ruft nicht doppelt ab, solange ein Abruf läuft", async () => {
    state.run.isPending = true;
    const refresh = await setup({});
    await refresh();
    expect(state.run.mutateAsync).not.toHaveBeenCalled();
  });

  it("sagt einmal, wenn das Laden scheitert", async () => {
    const refresh = await setup({});
    load.mockRejectedValue(new Error("Server nicht erreichbar"));
    await refresh();
    expect(show).toHaveBeenCalledOnce();
    expect(show).toHaveBeenCalledWith(expect.stringContaining("Server nicht erreichbar"), "error");
    load.mockResolvedValue("neu");
  });
});
