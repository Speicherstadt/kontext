import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { useMailAccounts } from "./accounts";

const MAIL = { "urn:ietf:params:jmap:mail": {} };
const account = (name: string, isPersonal = false) => ({
  name,
  isPersonal,
  accountCapabilities: MAIL,
});
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/auth/session", () => ({
  useSession: () => ({
    data: {
      accounts: {
        info: account("info@"),
        rechnung: account("rechnung@"),
        anna: account("anna@", true),
      },
    },
  }),
}));
vi.mock("@/directory/queries", () => ({
  usePrincipals: () => ({ data: ["info", "rechnung"].map((id) => ({ id, type: "group" })) }),
}));
vi.mock("@/jmap/mail", async (original) => ({
  ...(await original<typeof import("@/jmap/mail")>()),
  listMailboxes: async () => [
    {
      id: "a",
      role: "inbox",
      privateMetadata: { "kontext.firsttris.github.io": { mailboxOrder: ["rechnung", "info"] } },
    },
  ],
}));
it("zeigt die Postfächer in der gespeicherten Reihenfolge", async () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useMailAccounts(), { wrapper });
  await waitFor(() =>
    expect(result.current.map(({ id }) => id)).toEqual(["anna", "rechnung", "info"]),
  );
});
