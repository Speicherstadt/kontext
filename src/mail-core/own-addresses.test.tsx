import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MailAccount } from "@/lib/mail-accounts";
import { useBadgeAddresses, useOwnAddresses } from "./own-addresses";

const JONAS = "jonas@weber-haustechnik.test";
const INFO = "info@weber-haustechnik.test";
const INFO_SOLAR = "info@weber-solar.test";

const accounts: MailAccount[] = [
  { id: "jonas", name: JONAS, isPersonal: true, isReadOnly: false, kind: "own" },
  { id: "info", name: INFO, isPersonal: false, isReadOnly: false, kind: "shared" },
];

/**
 * Stalwart lists in a member's identities every address of the groups the member belongs to, also
 * their addresses in a second domain (crates/common/src/cache/principals.rs, `build_account_info`:
 * all of `group.addresses`, each in every name of its domain).
 */
const identities = vi.hoisted(() => ({
  byAccount: {} as Record<string, string[] | Promise<string[]>>,
  asked: [] as string[],
}));

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("./accounts", () => ({
  useMailAccounts: () => accounts,
  identitiesQuery: (_client: unknown, accountId: string) => ({
    queryKey: [accountId, "identities"],
    queryFn: async () => {
      identities.asked.push(accountId);
      return (await (identities.byAccount[accountId] ?? [])).map((email) => ({
        id: `${accountId}-${email}`,
        name: email === JONAS ? "Jonas Weber" : "Weber Haustechnik",
        email,
      }));
    },
  }),
}));

/** Die weiteren Postfächer (Gmail, GMX, …); null, wo der Server sie nicht anbietet. */
const external = vi.hoisted(() => ({
  accounts: null as { email: string; status: string }[] | null,
}));
vi.mock("@/external-accounts/queries", () => ({
  useExternalAccounts: () => ({ data: external.accounts }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("useOwnAddresses", () => {
  afterEach(cleanup);

  it("does not count a shared mailbox's address in a second domain as the person's own", async () => {
    identities.byAccount = { jonas: [JONAS, INFO, INFO_SOLAR], info: [INFO, INFO_SOLAR] };
    const { result } = renderHook(() => useOwnAddresses(), { wrapper });
    await waitFor(() => expect(result.current.of("info")).toEqual([INFO, INFO_SOLAR]));
    expect(result.current.of("jonas")).toEqual([JONAS]);
    expect(result.current.label(accounts[0]!)).toBe(JONAS);
  });

  it("keeps the person's own second address", async () => {
    const JONAS_SOLAR = "jonas@weber-solar.test";
    identities.byAccount = {
      jonas: [JONAS, JONAS_SOLAR, INFO, INFO_SOLAR],
      info: [INFO, INFO_SOLAR],
    };
    const { result } = renderHook(() => useOwnAddresses(), { wrapper });
    await waitFor(() => expect(result.current.of("info")).toEqual([INFO, INFO_SOLAR]));
    expect(result.current.of("jonas")).toEqual([JONAS, JONAS_SOLAR]);
    expect(result.current.label(accounts[0]!)).toBe("Jonas Weber");
  });
});

describe("useBadgeAddresses (#570)", () => {
  const GMX = "jonas.weber@gmx.test";
  const GMAIL = "jonas.weber@gmail.test";

  afterEach(() => {
    cleanup();
    external.accounts = null;
  });

  const both = () =>
    renderHook(() => ({ badge: useBadgeAddresses(), own: useOwnAddresses() }), { wrapper });

  it("adds the other mailboxes to the own one, also one whose sign-in failed", async () => {
    identities.byAccount = { jonas: [JONAS, INFO], info: [INFO] };
    external.accounts = [
      { email: GMX, status: "ok" },
      { email: GMAIL, status: "error" },
    ];
    const { result } = both();
    await waitFor(() => expect(result.current.badge("jonas")).toEqual([JONAS, GMX, GMAIL]));
    expect(result.current.badge("info")).toEqual([INFO]);
  });

  it("leaves the own addresses and the mailbox's name as they are", async () => {
    identities.byAccount = { jonas: [JONAS, INFO], info: [INFO] };
    external.accounts = [{ email: GMX, status: "ok" }];
    const { result } = both();
    await waitFor(() => expect(result.current.badge("jonas")).toEqual([JONAS, GMX]));
    expect(result.current.own.of("jonas")).toEqual([JONAS]);
    expect(result.current.own.label(accounts[0]!)).toBe(JONAS);
  });

  it("is the own addresses without other mailboxes or where the server has none", async () => {
    identities.byAccount = { jonas: [JONAS, INFO], info: [INFO] };
    external.accounts = [];
    const { result, rerender } = both();
    await waitFor(() => expect(result.current.badge("jonas")).toEqual([JONAS]));
    external.accounts = null;
    rerender();
    expect(result.current.badge("jonas")).toEqual([JONAS]);
  });

  it("is empty until the own addresses are known", () => {
    identities.byAccount = { jonas: [JONAS, INFO], info: [INFO] };
    external.accounts = [{ email: GMX, status: "ok" }];
    const { result } = both();
    expect(result.current.badge("jonas")).toEqual([]);
  });
});

describe("useOwnAddresses: ready", () => {
  const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const render = () => {
    const queries = client();
    return renderHook(() => useOwnAddresses(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queries}>{children}</QueryClientProvider>
      ),
    }).result;
  };
  afterEach(cleanup);

  it("waits for the shared mailboxes' identities", async () => {
    const pending = Promise.withResolvers<string[]>();
    identities.byAccount = { jonas: [JONAS, INFO], info: pending.promise };
    const result = render();
    expect(result.current.ready("jonas")).toBe(false);
    await waitFor(() => expect(identities.asked).toContain("info"));
    expect(result.current.ready("jonas")).toBe(false);
    expect(result.current.ready("info")).toBe(false);
    pending.resolve([INFO]);
    await waitFor(() => expect(result.current.ready("jonas")).toBe(true));
    expect(result.current.ready("info")).toBe(true);
  });

  it("is final when a shared mailbox's identities cannot be read", async () => {
    const failed = Promise.reject(new Error("forbidden"));
    failed.catch(() => {});
    identities.byAccount = { jonas: [JONAS, INFO], info: failed };
    const result = render();
    await waitFor(() => expect(result.current.ready("info")).toBe(true));
    expect(result.current.ready("jonas")).toBe(true);
    expect(result.current.of("info")).toEqual([]);
  });

  it("is final for a mailbox only shared for reading, whose identities never come", async () => {
    identities.byAccount = { jonas: [JONAS] };
    const result = render();
    await waitFor(() => expect(result.current.ready("info")).toBe(true));
    expect(result.current.of("info")).toEqual([]);
  });
});
