import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMailAccountState } from "./accounts";

const MAIL = { "urn:ietf:params:jmap:mail": {} };

/**
 * Jonas's JMAP session: Stalwart lists not only his own account but every account that shared
 * anything with him, Max's because of a shared address book (`access_to` in
 * crates/common/src/auth/access_token.rs), with the same capabilities as his own.
 */
const session = vi.hoisted(() => ({
  data: undefined as unknown,
  folders: {} as Record<string, Promise<unknown[]>>,
}));

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/auth/session", () => ({ useSession: () => ({ data: session.data }) }));
vi.mock("@/directory/queries", () => ({ usePrincipals: () => ({ data: [] }) }));
vi.mock("@/jmap/mail", async (original) => ({
  ...(await original<typeof import("@/jmap/mail")>()),
  listMailboxes: (_client: unknown, accountId: string) => session.folders[accountId],
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

afterEach(cleanup);

describe("useMailAccountState", () => {
  it("is ready only once the folders of a colleague's account have answered", async () => {
    let answer: (folders: unknown[]) => void = () => {};
    session.data = {
      accounts: {
        jonas: {
          name: "jonas@weber-haustechnik.test",
          isPersonal: true,
          accountCapabilities: MAIL,
        },
        max: { name: "max@weber-haustechnik.test", isPersonal: false, accountCapabilities: MAIL },
      },
    };
    session.folders = { max: new Promise((resolve) => (answer = resolve)) };
    const { result } = renderHook(() => useMailAccountState(), { wrapper });
    expect(result.current.ready).toBe(false);
    // An address book only: no mail folders, so no mailbox.
    answer([]);
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.accounts.map((account) => account.id)).toEqual(["jonas"]);
  });

  it("is not ready while the session loads", () => {
    session.data = undefined;
    const { result } = renderHook(() => useMailAccountState(), { wrapper });
    expect(result.current).toEqual({ accounts: [], ready: false });
  });
});
