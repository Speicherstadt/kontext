/** Die Treffer von „Ordner filtern“: dieselben Einträge wie in der Seitenleiste. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import type { MailAccount } from "@/lib/mail-accounts";
import { FolderHits } from "./folder-hits";

const stub = vi.hoisted(() => ({
  flagged: {} as Record<string, number>,
  folders: {} as Record<string, unknown>,
}));
const ACCOUNTS = [
  { id: "anna", name: "anna@", isPersonal: true, kind: "own" },
  { id: "info", name: "info@", isPersonal: false, kind: "shared" },
] as MailAccount[];

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("@/jmap/mail", async (original) => ({
  ...(await original<object>()),
  countEmails: async (_: unknown, accountId: string) => stub.flagged[accountId] ?? 0,
}));
vi.mock("@/mail-core/own-addresses", () => ({
  useOwnAddresses: () => ({ label: ({ name }: MailAccount) => name }),
}));
vi.mock("./combined-folder-links", () => ({ useListedCombined: () => [] }));
vi.mock("../categories/queries", () => ({ useCategories: () => [] }));
vi.mock("../secure/queries", () => ({ useSecureMessages: () => [{ id: "s", unreadReplies: 2 }] }));
vi.mock("./queries", () => ({
  useMailAccounts: () => ACCOUNTS,
  useAllMailboxes: () => stub.folders,
}));

const box = (id: string, role: string | null, totalEmails: number): Mailbox =>
  ({ id, name: id, role, parentId: null, sortOrder: 0, totalEmails, unreadEmails: 0 }) as Mailbox;

const filter = (text: string) => {
  const open = { accountId: "anna", mailbox: undefined, flagged: false };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FolderHits text={text} open={open} />
    </QueryClientProvider>,
  );
};
const hits = () => screen.queryAllByRole("link").map((link) => link.textContent);

beforeEach(() => {
  stub.flagged = {};
  stub.folders = {
    anna: [box("a-in", "inbox", 1), box("a-drafts", "drafts", 0)],
    info: [box("i-in", "inbox", 1), box("i-drafts", "drafts", 0)],
  };
});
afterEach(cleanup);

it("findet „Vertraulich gesendet“, das in der Seitenleiste unter den Standardordnern steht", () => {
  filter("vertraulich");
  expect(hits()).toEqual(["Vertraulich gesendet2"]);
  expect(screen.getByRole("link").getAttribute("href")).toBe("/secure");
});

it("nennt „Markiert“ eines anderen Postfachs nur, wenn dort etwas markiert ist", async () => {
  filter("markiert");
  expect(hits()).toEqual(["Markiert"]);
  cleanup();
  stub.flagged = { info: 3 };
  filter("markiert");
  await vi.waitFor(() => expect(hits()).toEqual(["Markiert", "Markiertinfo@3"]));
});

it("lässt leere Standardordner anderer Postfächer weg wie die Seitenleiste", () => {
  filter("entwürfe");
  expect(hits()).toEqual(["Entwürfe"]);
});
