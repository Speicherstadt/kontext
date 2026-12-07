import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Invocation } from "@/jmap/client";
import type { FirstContactMail } from "@/lib/first-contact";
import { useFirstContacts } from "./first-contact";

/** The only sender the account already had mail with. */
const SUPPLIER = "alt@lieferant.example";

const server = vi.hoisted(() => ({ requests: [] as Invocation[][] }));

vi.mock("@/auth/auth", () => {
  const client = {
    request: async (calls: Invocation[]) => {
      server.requests.push(calls);
      return calls.map(([name, args, id]) => {
        const text = JSON.stringify(args.filter);
        return [name, { ids: text.includes(SUPPLIER) ? ["earlier"] : [] }, id];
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
    data: [{ id: "c1", emails: { e: { address: "petra@keller-elektro.test" } } }],
    isPending: false,
  }),
}));
vi.mock("./accounts", () => ({ useMailAccounts: () => [{ id: "a" }] }));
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
];

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("useFirstContacts", () => {
  afterEach(cleanup);

  it("marks only each new sender's first mail and asks with one request for the page", async () => {
    server.requests = [];
    const { result } = renderHook(() => useFirstContacts(page), { wrapper });
    await waitFor(() => expect(result.current).toEqual(new Set(["a/first", "a/other"])));
    expect(server.requests).toHaveLength(1);
    // Once per sender: neu@, the supplier and anfrage@; nobody known, nothing from inside.
    expect(server.requests[0]).toHaveLength(3);
  });
});
