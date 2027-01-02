import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Invocation } from "@/jmap/client";
import type { SenderMail } from "@/lib/sender-history";
import { refreshSenderHistory, useSenderHistories } from "./sender-history";

/** Welche der Mails „Erster Kontakt“ tragen. */
const useFirstContacts = (mails: SenderMail[]) => {
  const historyOf = useSenderHistories(mails);
  return new Set(
    mails.map((m) => `${m.accountId}/${m.id}`).filter((key) => historyOf(key).firstContact),
  );
};

/** The only sender the account already had mail with. */
const SUPPLIER = "alt@lieferant.example";
/** A sender whose earlier mail lies only in spam. */
const SPAMMER = "angebot@werbung.example";

const server = vi.hoisted(() => ({
  requests: [] as Invocation[][],
  /** Accounts that had mail with neu@kunde.example before. */
  knowsNew: new Set<string>(),
  contactsPending: false,
  /** Seit wann im Spam von Konto a eine Mail von SPAMMER liegt. */
  spamSince: "2026-11-30T09:00:00Z" as string | null,
  /** The folders of account a are still loading. */
  foldersPending: false,
}));

vi.mock("@/auth/auth", () => {
  const client = {
    request: async (calls: Invocation[]) => {
      server.requests.push(calls);
      return calls.map(([name, args, id]) => {
        if (name === "Email/get")
          return [
            name,
            {
              list: server.spamSince
                ? [{ from: [{ name: null, email: SPAMMER }], receivedAt: server.spamSince }]
                : [],
            },
            id,
          ];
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

const mail = (id: string, email: string, receivedAt: string, outside = true): SenderMail => ({
  accountId: "a",
  id,
  receivedAt,
  from: [{ name: null, email }],
  authenticationResults: outside ? OUTSIDE : null,
  mailboxIds: { "a-inbox": true },
});

const page: SenderMail[] = [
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
    // inside. Dazu zwei Aufrufe für den Spam-Ordner.
    expect(server.requests[0]).toHaveLength(6);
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

describe("Frühere Mails im Spam", () => {
  afterEach(() => {
    cleanup();
    server.spamSince = "2026-11-30T09:00:00Z";
  });
  const mails = [
    mail("later", SPAMMER, "2026-12-02T03:00:00Z"),
    mail("after-spam", SPAMMER, "2026-12-01T03:00:00Z"),
    mail("before-spam", SPAMMER, "2026-11-01T03:00:00Z"),
    { ...mail("is-spam", SPAMMER, "2026-12-03T03:00:00Z"), mailboxIds: { "a-junk": true } },
    mail("contact", "petra@keller-elektro.test", "2026-12-01T06:00:00Z"),
  ];

  it("trägt jede spätere Mail der Adresse, keine ältere und keine im Spam, mit einer Anfrage", async () => {
    server.requests = [];
    const { result } = renderHook(() => useSenderHistories(mails), { wrapper });
    await waitFor(() => expect(result.current("a/later").earlierSpam).toBe(true));
    expect(result.current("a/after-spam").earlierSpam).toBe(true);
    for (const id of ["before-spam", "is-spam", "contact"])
      expect(result.current(`a/${id}`).earlierSpam).toBe(false);
    expect(server.requests).toHaveLength(1);
  });

  it("bleibt stehen, wenn die Liste eine ältere Mail desselben Absenders nachlädt", async () => {
    const queryClient = new QueryClient();
    const newer = mail("newer", SPAMMER, "2026-12-12T03:00:00Z");
    const older = mail("older", SPAMMER, "2026-12-11T03:00:00Z");
    const seen: boolean[] = [];
    const { result, rerender } = renderHook(
      ({ rows }: { rows: SenderMail[] }) => {
        const historyOf = useSenderHistories(rows);
        seen.push(historyOf("a/newer").earlierSpam);
        return historyOf;
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        ),
        initialProps: { rows: [newer] },
      },
    );
    await waitFor(() => expect(result.current("a/newer").earlierSpam).toBe(true));
    seen.length = 0;
    rerender({ rows: [newer, older] });
    await waitFor(() => expect(result.current("a/older").firstContact).toBe(true));
    expect(seen).not.toContain(false);
  });

  it("zeigt beim Nachladen den jüngsten Stand des Spam-Ordners, keinen älteren aus dem Cache", async () => {
    server.spamSince = null;
    const queryClient = new QueryClient();
    const key = (before: string) => ["sender-history", "a", SPAMMER, before];
    // Die Liste fragte zuerst, danach die geöffnete ältere Mail; nach „Spam leeren“ lud nur die Liste neu.
    queryClient.setQueryData(
      key("2026-12-12T03:00:00Z"),
      { earlier: false, spamSince: null },
      { updatedAt: 2000 },
    );
    queryClient.setQueryData(
      key("2026-12-11T03:00:00Z"),
      { earlier: false, spamSince: "2026-11-30T09:00:00Z" },
      { updatedAt: 1000 },
    );
    const third = mail("third", SPAMMER, "2026-12-10T03:00:00Z");
    const seen: boolean[] = [];
    const { result } = renderHook(
      () => {
        const historyOf = useSenderHistories([third]);
        seen.push(historyOf("a/third").earlierSpam);
        return historyOf;
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        ),
      },
    );
    await waitFor(() => expect(result.current("a/third").firstContact).toBe(true));
    expect(seen).not.toContain(true);
  });

  it("verschwindet, wenn der Spam-Ordner sich ändert und neu gefragt wird", async () => {
    const queryClient = new QueryClient();
    const { result } = renderHook(() => useSenderHistories(mails), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });
    await waitFor(() => expect(result.current("a/later").earlierSpam).toBe(true));
    server.spamSince = null;
    await refreshSenderHistory(queryClient, "a");
    await waitFor(() => expect(result.current("a/later").earlierSpam).toBe(false));
  });
});
