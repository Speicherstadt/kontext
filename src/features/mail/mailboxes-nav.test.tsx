import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import type { MailAccount } from "@/lib/mail-accounts";
import { MailboxesNav } from "./mailboxes-nav";

const mocks = vi.hoisted(() => ({ folders: {} as Record<string, unknown> }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => true }));
vi.mock("../secure/queries", () => ({ useSecureMessages: () => ({}) }));
vi.mock("./queries", () => ({
  useMailAccounts: () =>
    [
      { id: "anna", name: "anna@", isPersonal: true, kind: "own" },
      { id: "info", name: "info@", isPersonal: false, kind: "shared" },
      { id: "rechnung", name: "rechnung@", isPersonal: false, kind: "shared" },
    ] as MailAccount[],
  useAllMailboxes: () => mocks.folders,
  useUpdateFolders: () => ({ mutate: vi.fn() }),
}));

afterEach(cleanup);

const inbox = (id: string): Mailbox[] => [
  {
    id,
    name: "Inbox",
    role: "inbox",
    parentId: null,
    sortOrder: 0,
    totalEmails: 0,
    unreadEmails: 0,
  },
];

const menus = () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MailboxesNav
        accountId="anna"
        mailbox={undefined}
        dropTarget={() => ({}) as never}
        flagged={false}
        unified={false}
        onNewFolder={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return screen.queryAllByRole("button", { name: /^Postfachmenü/ });
};

it("bietet das Umsortieren an, sobald die gespeicherte Reihenfolge bekannt ist", () => {
  mocks.folders = { anna: inbox("a"), info: inbox("i"), rechnung: inbox("r") };
  expect(menus()).toHaveLength(2);
});

// Sonst ersetzte ein Schritt die gespeicherte Reihenfolge durch die voreingestellte.
it("bietet es nicht an, solange die eigenen Ordner fehlen", () => {
  mocks.folders = { info: inbox("i"), rechnung: inbox("r") };
  expect(menus()).toHaveLength(0);
});
