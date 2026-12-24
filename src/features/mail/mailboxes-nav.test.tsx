import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import type { MailAccount } from "@/lib/mail-accounts";
import { MailboxesNav } from "./mailboxes-nav";

const mocks = vi.hoisted(() => ({
  folders: {} as Record<string, unknown>,
  // Je Postfach, was die Sitzung zum Anlegen ganz oben sagt; fehlt es, ist es unbekannt.
  topLevel: {} as Record<string, boolean>,
}));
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
    (
      [
        { id: "anna", name: "anna@", isPersonal: true, kind: "own" },
        { id: "info", name: "info@", isPersonal: false, kind: "shared" },
        { id: "rechnung", name: "rechnung@", isPersonal: false, kind: "shared" },
      ] as MailAccount[]
    ).map((account) => ({ ...account, mayCreateTopLevel: mocks.topLevel[account.id] })),
  useAllMailboxes: () => mocks.folders,
  useUpdateFolders: () => ({ mutate: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  mocks.topLevel = {};
});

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

const nav = () =>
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

const menus = () => {
  nav();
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

const newFolderButtons = () => {
  nav();
  return screen
    .getAllByRole("button", { name: /^Ordner anlegen in / })
    .map((button) => button.getAttribute("aria-label"));
};
const queryNewFolder = () => {
  nav();
  return screen.queryAllByRole("button", { name: /^Ordner anlegen in / });
};

const folder = (id: string, mayCreateChild: boolean, role: string | null = null): Mailbox => ({
  ...(inbox(id)[0] as Mailbox),
  id,
  name: id,
  role,
  myRights: { mayCreateChild },
});

it("zeigt „+“ überall, solange die Sitzung nichts über das Anlegen sagt", () => {
  mocks.folders = { anna: inbox("a"), info: inbox("i"), rechnung: inbox("r") };
  expect(newFolderButtons()).toEqual(["Ordner anlegen in info@", "Ordner anlegen in rechnung@"]);
});

it("zeigt kein „+“ an einem Postfach, in dem man nirgends anlegen darf", () => {
  mocks.topLevel = { info: false };
  mocks.folders = {
    anna: inbox("a"),
    info: [...inbox("i"), folder("k", false)],
    rechnung: inbox("r"),
  };
  expect(newFolderButtons()).toEqual(["Ordner anlegen in rechnung@"]);
});

// Eine Gruppe, die man nur liest, ist `kind: "shared"` wie eine mit Mitgliedschaft.
it("zeigt „+“ an einem Postfach ohne Recht ganz oben, wenn ein Ordner Unterordner aufnimmt", () => {
  mocks.topLevel = { info: false, rechnung: false };
  mocks.folders = {
    anna: inbox("a"),
    info: [...inbox("i"), folder("k", true)],
    rechnung: [...inbox("r"), folder("l", false)],
  };
  expect(newFolderButtons()).toEqual(["Ordner anlegen in info@"]);
});

it("zeigt „+“ nicht kurz, solange die Ordner eines Postfachs ohne Recht ganz oben laden", () => {
  mocks.topLevel = { info: false };
  mocks.folders = { anna: inbox("a"), rechnung: inbox("r") };
  expect(queryNewFolder()).toHaveLength(1);
});
