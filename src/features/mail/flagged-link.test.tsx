import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import type { MailAccount } from "@/lib/mail-accounts";
import { matchCount } from "./combined-folders";
import { StandardFolders } from "./mail-sidebar-nav";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/auth/auth", () => ({ useClient: () => ({ request }) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("../secure/queries", () => ({ useSecureMessages: () => [] }));
vi.mock("./folder-menu", () => ({
  NO_MENU: "",
  FolderRow: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

afterEach(() => {
  cleanup();
  request.mockReset();
});

const account = { id: "own", name: "jonas@", isPersonal: true, kind: "own" } as MailAccount;
const folder = { id: "k", name: "Kunden", role: null } as Mailbox;
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const info = { id: "info", name: "info@", isPersonal: false, kind: "shared" } as MailAccount;
const show = (
  isPending: boolean,
  mailboxes: Mailbox[],
  { of = account, flagged = false, total = 7 } = {},
) => {
  request.mockResolvedValue([["Email/query", { total }, "q"]]);
  render(
    <QueryClientProvider client={newClient()}>
      <StandardFolders
        isPending={isPending}
        standard={[]}
        mailboxes={mailboxes}
        account={of}
        accountId="own"
        mailbox={undefined}
        flagged={flagged}
        secure={false}
        dropTarget={() => ({}) as never}
      />
    </QueryClientProvider>,
  );
};

describe("„Markiert“ in der Seitenleiste", () => {
  it("steht mit Zahl da, auch wenn das Postfach keinen Posteingang zeigt", async () => {
    show(false, [folder]);
    expect(await screen.findByText("7")).toBeTruthy();
    expect(screen.getByText("Markiert")).toBeTruthy();
  });

  it("fehlt in einem anderen Postfach ohne markierte Mail", async () => {
    show(false, [folder], { of: info, total: 0 });
    await waitFor(() => expect(request).toHaveBeenCalled());
    await expect(screen.findByText("Markiert", {}, { timeout: 100 })).rejects.toThrow();
  });

  it.each([
    ["in einem anderen Postfach mit markierter Mail", { of: info, total: 1 }],
    [
      "in einem anderen Postfach ohne markierte Mail, solange es offen ist",
      { of: info, total: 0, flagged: true },
    ],
    ["im eigenen Postfach ohne markierte Mail", { total: 0 }],
  ])("steht da: %s", async (_, options) => {
    show(false, [folder], options);
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(await screen.findByText("Markiert")).toBeTruthy();
  });

  // Ohne Ordner fehlen der Abfrage Papierkorb und Spam: Sie zählte beide mit.
  it.each([
    ["laden", true],
    ["nicht geladen werden konnten", false],
  ])("fehlt und zählt nicht, solange die Ordner %s", (_, isPending) => {
    show(isPending, []);
    expect(screen.queryByText("Markiert")).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it("zählt neu, wenn ein Push die Daten des Kontos ungültig macht", async () => {
    request
      .mockResolvedValueOnce([["Email/query", { total: 3 }, "q"]])
      .mockResolvedValue([["Email/query", { total: 4 }, "q"]]);
    const queries = newClient();
    const query = {
      ...matchCount({ request } as never, "own", { mailboxId: "k" }),
      staleTime: Number.POSITIVE_INFINITY,
    };
    expect(await queries.fetchQuery(query)).toBe(3);
    await queries.invalidateQueries({ queryKey: ["own"] });
    expect(await queries.fetchQuery(query)).toBe(4);
  });
});
