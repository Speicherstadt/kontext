import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Invocation } from "@/jmap/client";
import type { FirstContactMail } from "@/lib/first-contact";
import { useFirstContacts } from "./first-contact";

/** The only sender the account already had mail with. */
const SUPPLIER = "alt@lieferant.example";
/** A sender whose earlier mail lies only in spam. */
const SPAMMER = "angebot@werbung.example";

const server = vi.hoisted(() => ({
  requests: [] as Invocation[][],
  /** Accounts that had mail with neu@kunde.example before. */
  knowsNew: new Set<string>(),
  contactsPending: false,
  /** The folders of account a are still loading. */
  foldersPending: false,
}));

vi.mock("@/auth/auth", () => {
  const client = {
    request: async (calls: Invocation[]) => {
      server.requests.push(calls);
      return calls.map(([name, args, id]) => {
        const text = JSON.stringify(args.filter);
        const earlier =
          text.includes(SUPPLIER) ||
          (text.includes("neu@kunde.example") && server.knowsNew.has(String(args.accountId))) ||
          (text.includes(SPAMMER) && !text.includes('"inMailboxOtherThan":["a-junk"]'));
        return [name, { ids: earlier ? ["earlier"] : [] }, id];
      });
    },
  };
  return { useClient: () => client };
});
vi.mock("@/directory/queries", () => ({
  usePrincipals: () => ({
    data: [{ id: "anna", type: "individual", name: "anna", email: "anna@weber-haustechnik.test" }],
    isLoading: false,
  }),
}));
vi.mock("@/contacts-core/queries", () => ({
  useContacts: () => ({
    // While the books load, no cards yet (contacts-core/queries.ts `useContacts`).
    data: server.contactsPending
      ? []
      : [{ id: "c1", emails: { e: { address: "petra@keller-elektro.test" } } }],
    isPending: server.contactsPending,
  }),
}));
vi.mock("./accounts", () => ({
  useMailAccounts: () => [{ id: "a" }, { id: "info" }],
  useAllMailboxes: () => ({
    ...(server.foldersPending
      ? {}
      : {
          a: [
            { id: "a-inbox", role: "inbox" },
            { id: "a-junk", role: "junk" },
          ],
        }),
    info: [{ id: "info-inbox", role: "inbox" }],
  }),
}));
vi.mock("./own-addresses", () => ({
  useOwnAddresses: () => ({ of: () => ["jonas@weber-haustechnik.test"] }),
}));

const OUTSIDE = ["mx.weber-haustechnik.test; spf=pass smtp.mailfrom=x; dmarc=pass header.from=x"];

const mail = (id: string, email: string, receivedAt: string, outside = true): FirstContactMail => ({
  accountId: "a",
  id,
  receivedAt,
  from: [{ name: null, email }],
  authenticationResults: outside ? OUTSIDE : null,
});

const page: FirstContactMail[] = [
  mail("second", "neu@kunde.example", "2026-12-03T09:00:00Z"),
  mail("first", "neu@kunde.example", "2026-12-02T09:00:00Z"),
  mail("supplier", SUPPLIER, "2026-12-02T08:00:00Z"),
  mail("other", "anfrage@bau.example", "2026-12-01T08:00:00Z"),
  mail("colleague", "anna@weber-haustechnik.test", "2026-12-01T07:00:00Z"),
  mail("contact", "petra@keller-elektro.test", "2026-12-01T06:00:00Z"),
  mail("own", "jonas@weber-haustechnik.test", "2026-12-01T05:00:00Z"),
  mail("inside", "neu2@kunde.example", "2026-12-01T04:00:00Z", false),
  mail("spam-before", SPAMMER, "2026-12-01T03:00:00Z"),
];

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("useFirstContacts", () => {
  afterEach(cleanup);

  it("marks only each new sender's first mail and asks with one request for the page", async () => {
    server.requests = [];
    const { result } = renderHook(() => useFirstContacts(page), { wrapper });
    // The spammer's earlier mail lies only in spam: it does not count as a contact.
    await waitFor(() =>
      expect(result.current).toEqual(new Set(["a/first", "a/other", "a/spam-before"])),
    );
    expect(server.requests).toHaveLength(1);
    // Once per sender: neu@, the supplier, anfrage@ and the spammer; nobody known, nothing from
    // inside.
    expect(server.requests[0]).toHaveLength(4);
  });
});

describe("useFirstContacts with several accounts and while loading", () => {
  afterEach(() => {
    cleanup();
    server.knowsNew = new Set();
    server.contactsPending = false;
    server.foldersPending = false;
  });

  it("answers per account: the same mail to the own and the shared mailbox", async () => {
    server.requests = [];
    server.knowsNew = new Set(["a"]);
    const client = new QueryClient();
    const shared = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    // Delivered to both at once: the same sender and the same receivedAt.
    const own = mail("own-copy", "neu@kunde.example", "2026-12-04T09:00:00Z");
    const info = { ...own, accountId: "info", id: "info-copy" };
    const first = renderHook(() => useFirstContacts([own]), { wrapper: shared });
    await waitFor(() => expect(server.requests).toHaveLength(1));
    await waitFor(() => expect(first.result.current).toEqual(new Set()));
    const second = renderHook(() => useFirstContacts([info]), { wrapper: shared });
    await waitFor(() => expect(second.result.current).toEqual(new Set(["info/info-copy"])));
  });

  it("asks nothing and marks nothing while the address books load", async () => {
    server.requests = [];
    server.contactsPending = true;
    const contact = [mail("contact", "petra@keller-elektro.test", "2026-12-01T06:00:00Z")];
    const { result } = renderHook(() => useFirstContacts(contact), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.requests).toEqual([]);
    expect(result.current).toEqual(new Set());
  });

  it("asks only once the account's folders are known, so an earlier mail in spam never counts", async () => {
    server.requests = [];
    server.foldersPending = true;
    const spam = [mail("spam-before", SPAMMER, "2026-12-01T03:00:00Z")];
    const { result, rerender } = renderHook(() => useFirstContacts(spam), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.requests).toEqual([]);
    server.foldersPending = false;
    rerender();
    await waitFor(() => expect(result.current).toEqual(new Set(["a/spam-before"])));
  });
});
