import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jmapError } from "@/jmap/client";
import { useMailAccountState } from "./accounts";

const MAIL = { "urn:ietf:params:jmap:mail": {} };

/**
 * Jonas's JMAP session: Stalwart lists not only his own account but every account that shared
 * anything with him, Max's because of a shared address book (`access_to` in
 * crates/common/src/auth/access_token.rs), with the same capabilities as his own.
 */
const JONAS_AND_MAX = {
  accounts: {
    jonas: { name: "jonas@weber-haustechnik.test", isPersonal: true, accountCapabilities: MAIL },
    max: { name: "max@weber-haustechnik.test", isPersonal: false, accountCapabilities: MAIL },
  },
};

// Was die Mocks antworten; jeder Test setzt es.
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
    session.data = JONAS_AND_MAX;
    session.folders = { max: new Promise((resolve) => (answer = resolve)) };
    const { result } = renderHook(() => useMailAccountState(), { wrapper });
    expect(result.current.ready).toBe(false);
    // An address book only: no mail folders, so no mailbox.
    answer([]);
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.accounts.map((account) => account.id)).toEqual(["jonas"]);
  });

  // Stalwart beantwortet Mailbox/get für ein Konto, das einem nur ein Adressbuch freigibt, mit
  // dem Fehler accountNotSupportedByMethod, nicht mit einer leeren Liste (`assert_has_access` in
  // crates/jmap/src/api/request.rs, `account_error` in crates/jmap/src/api/auth.rs, v1.2.4).
  it("is ready once Stalwart refuses the folders of a colleague's account", async () => {
    session.data = JONAS_AND_MAX;
    const refused = Promise.reject(
      jmapError("Account not supported by method", "accountNotSupportedByMethod"),
    );
    refused.catch(() => undefined);
    session.folders = { max: refused };
    const { result } = renderHook(() => useMailAccountState(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.accounts.map((account) => account.id)).toEqual(["jonas"]);
  });

  // Stalwart sagt je Konto, ob man ganz oben anlegen darf (to_account_capabilities in
  // crates/jmap-proto/src/request/capability.rs); bei einer Vertretung ist es false.
  it("reads mayCreateTopLevelMailbox of each account, undefined where the session does not say", async () => {
    const mail = (extra: object) => ({ "urn:ietf:params:jmap:mail": extra });
    session.data = {
      accounts: {
        jonas: {
          name: "jonas@weber-haustechnik.test",
          isPersonal: true,
          accountCapabilities: mail({ mayCreateTopLevelMailbox: true }),
        },
        max: {
          name: "max@weber-haustechnik.test",
          isPersonal: false,
          accountCapabilities: mail({ mayCreateTopLevelMailbox: false }),
        },
        anna: { name: "anna@weber-haustechnik.test", isPersonal: false, accountCapabilities: MAIL },
      },
    };
    session.folders = {
      max: Promise.resolve([{ id: "i" }]),
      anna: Promise.resolve([{ id: "j" }]),
    };
    const { result } = renderHook(() => useMailAccountState(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(
      Object.fromEntries(result.current.accounts.map((a) => [a.id, a.mayCreateTopLevel])),
    ).toEqual({ jonas: true, max: false, anna: undefined });
  });

  it("is not ready while the session loads", () => {
    session.data = undefined;
    const { result } = renderHook(() => useMailAccountState(), { wrapper });
    expect(result.current).toEqual({ accounts: [], ready: false });
  });
});
